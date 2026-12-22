import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseItem } from '../parser/itemParser'
import { applyChoices, buildCustomQuery, editableFilters, weaponDps } from './customQuery'
import statsFixture from './fixtures/trade-stats-subset.json'
import { buildRareQuery, buildTypeQuery, DEFAULT_QUERY_OPTIONS } from './rareQuery'
import type { TradeStatGroup } from './trade'
import { StatIndex } from './tradeStats'

const stats = new StatIndex((statsFixture as unknown as { result: TradeStatGroup[] }).result)
const fixture = (f: string) => parseItem(readFileSync(join(__dirname, '../parser/fixtures', f), 'utf8'))

const body = fixture('provisional-rare-body-runes.txt')
const bodyBuilt = buildRareQuery(body, stats, DEFAULT_QUERY_OPTIONS)
const bodyFilters = editableFilters(body, bodyBuilt, 80)

const BOW = `Item Class: Bows
Rarity: Rare
Doom Song
Warmonger Bow
--------
Quality: +20% (augmented)
Physical Damage: 100-200 (augmented)
Fire Damage: 10-20 (augmented)
Lightning Damage: 1-49 (augmented)
Critical Hit Chance: 5.00%
Attacks per Second: 1.20
--------
Item Level: 81
--------
+89 to maximum Life
`

describe('weaponDps', () => {
  it('separa físico, elemental e total', () => {
    const dps = weaponDps(parseItem(BOW))!
    expect(dps.physical).toBeCloseTo(180)
    expect(dps.elemental).toBeCloseTo(48)
    expect(dps.total).toBeCloseTo(228)
  })

  it('soma vários elementos na mesma linha', () => {
    const text = BOW.replace(
      /Fire Damage.*\nLightning Damage.*/,
      'Elemental Damage: 10-20 (fire), 1-49 (lightning)'
    )
    expect(weaponDps(parseItem(text))!.elemental).toBeCloseTo(48)
  })

  it('item sem ataque não tem DPS', () => {
    expect(weaponDps(body)).toBeUndefined()
  })
})

describe('editableFilters', () => {
  it('mods vêm marcados; filtros do item vêm desmarcados', () => {
    expect(bodyFilters.filter((f) => f.group === 'mod').every((f) => f.enabled)).toBe(true)
    expect(bodyFilters.filter((f) => f.group === 'item').some((f) => f.enabled)).toBe(false)
  })

  it('armadura: base, item level, qualidade, soquetes, defesa e corrompido', () => {
    const items = Object.fromEntries(bodyFilters.filter((f) => f.group === 'item').map((f) => [f.id, f]))
    expect(items['base']).toMatchObject({ label: 'Mesma base (Full Plate)' })
    expect(items['ilvl']).toMatchObject({ value: 79, min: 79 })
    expect(items['quality']).toMatchObject({ value: 20, min: 20 })
    expect(items['sockets']).toMatchObject({ value: 2, min: 2 })
    expect(items['ar']).toMatchObject({ value: 612, min: 489 }) // 80%
    expect(items['corrupted']!.label).toBe('Corrompido')
    expect(items['dps']).toBeUndefined()
  })

  it('arma: DPS total, físico e elemental', () => {
    const bow = parseItem(BOW)
    const ids = editableFilters(bow, buildRareQuery(bow, stats, DEFAULT_QUERY_OPTIONS), 80)
    expect(ids.find((f) => f.id === 'dps')).toMatchObject({ value: 228, min: 182 })
    expect(ids.find((f) => f.id === 'pdps')).toMatchObject({ value: 180, min: 144 })
    expect(ids.find((f) => f.id === 'edps')).toMatchObject({ value: 48, min: 38 })
    expect(ids.find((f) => f.id === 'corrupted')!.label).toBe('Não corrompido')
  })
})

describe('buildCustomQuery', () => {
  it('só o que está marcado entra, e tudo marcado é obrigatório', () => {
    const mods = bodyFilters.filter((f) => f.group === 'mod')
    const chosen = applyChoices(bodyFilters, [
      ...mods.map((m, i) => ({ id: m.id, enabled: i === 0, min: 5 })),
      { id: 'ilvl', enabled: true, min: 75 },
      { id: 'ar', enabled: true, min: 500 },
      { id: 'corrupted', enabled: true }
    ])
    const q = buildCustomQuery(bodyBuilt, chosen).query.query
    expect(q.stats).toEqual([
      { type: 'and', filters: [{ id: bodyBuilt.filters[0]!.statId, value: { min: 5 } }] }
    ])
    expect(q.type).toBeUndefined() // base não marcada: qualquer base da categoria
    expect(q.filters!['type_filters']!.filters).toMatchObject({
      category: { option: 'armour.chest' },
      ilvl: { min: 75 }
    })
    expect(q.filters!['equipment_filters']!.filters).toEqual({ ar: { min: 500 } })
    expect(q.filters!['misc_filters']!.filters).toEqual({ corrupted: { option: 'true' } })
  })

  it('marcar a base exige a mesma base', () => {
    const chosen = applyChoices(bodyFilters, [{ id: 'base', enabled: true }])
    expect(buildCustomQuery(bodyBuilt, chosen).query.query.type).toBe('Full Plate')
  })

  it('não altera a busca original', () => {
    const before = JSON.stringify(bodyBuilt)
    buildCustomQuery(bodyBuilt, applyChoices(bodyFilters, [{ id: 'ilvl', enabled: true, min: 75 }]))
    expect(JSON.stringify(bodyBuilt)).toBe(before)
  })

  it('item normal: mantém a base e aceita item level', () => {
    const normal = parseItem('Item Class: Rings\nRarity: Normal\nRuby Ring\n--------\nItem Level: 82\n')
    const built = buildTypeQuery(normal, DEFAULT_QUERY_OPTIONS)
    const list = editableFilters(normal, built, 80)
    expect(list.find((f) => f.id === 'base')).toBeUndefined()
    const q = buildCustomQuery(built, applyChoices(list, [{ id: 'ilvl', enabled: true, min: 82 }])).query
      .query
    expect(q.type).toBe('Ruby Ring')
    expect(q.filters!['type_filters']!.filters).toMatchObject({ ilvl: { min: 82 } })
  })

  it('waystone: o item level não apaga a categoria nem o tier', () => {
    const w = fixture('provisional-waystone.txt')
    const built = buildTypeQuery(w, DEFAULT_QUERY_OPTIONS)
    const list = applyChoices(editableFilters(w, built, 80), [{ id: 'ilvl', enabled: true, min: 70 }])
    const f = buildCustomQuery(built, list).query.query.filters!
    expect(f['type_filters']!.filters).toMatchObject({ category: { option: 'map.waystone' } })
    expect(f['map_filters']).toBeDefined()
  })
})

describe('applyChoices', () => {
  it('ignora ids desconhecidos e valores inválidos', () => {
    const r = applyChoices(bodyFilters, [
      { id: 'nada', enabled: true, min: 1 },
      { id: 'ilvl', enabled: true, min: Number.NaN },
      { id: 'quality', enabled: true, min: -4 }
    ])
    expect(r).toHaveLength(bodyFilters.length)
    expect(r.find((f) => f.id === 'ilvl')).toMatchObject({ enabled: true, min: undefined })
    expect(r.find((f) => f.id === 'quality')).toMatchObject({ min: 0 })
  })
})
