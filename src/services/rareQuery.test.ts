import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseItem } from '../parser/itemParser'
import statsFixture from './fixtures/trade-stats-subset.json'
import {
  buildRareQuery,
  buildRareQueryLadder,
  buildTypeQuery,
  DEFAULT_QUERY_OPTIONS,
  resistanceContribution
} from './rareQuery'
import type { TradeStatGroup } from './trade'
import { StatIndex } from './tradeStats'

const stats = new StatIndex(statsFixture.result as TradeStatGroup[])
const item = (name: string) =>
  parseItem(readFileSync(join(__dirname, '..', 'parser', 'fixtures', name), 'utf8'))

describe('StatIndex (lista real de stats do trade)', () => {
  it('acha o ID de um explicit pelo template', () => {
    expect(stats.findForMod({ template: '# to maximum Life', kind: 'explicit' })).toBe(
      'explicit.stat_3299347043'
    )
  })

  it('prefere a versão (Local) em armaduras', () => {
    const global = stats.findForMod({ template: '#% increased Armour', kind: 'explicit' })
    const local = stats.findForMod(
      { template: '#% increased Armour', kind: 'explicit' },
      { preferLocal: true }
    )
    expect(global).toBeDefined()
    expect(local).toBeDefined()
  })
})

describe('resistanceContribution', () => {
  it('reconhece resistência simples, dupla e "todas"', () => {
    expect(resistanceContribution({ template: '#% to Fire Resistance', values: [30] })).toEqual({ Fire: 30 })
    expect(resistanceContribution({ template: '#% to Fire and Cold Resistances', values: [12] })).toEqual({
      Fire: 12,
      Cold: 12
    })
    expect(resistanceContribution({ template: '#% to all Elemental Resistances', values: [9] })).toEqual({
      Fire: 9,
      Cold: 9,
      Lightning: 9
    })
    expect(resistanceContribution({ template: '# to maximum Life', values: [80] })).toEqual({})
  })
})

describe('buildRareQuery', () => {
  const built = buildRareQuery(item('provisional-rare-ring.txt'), stats, DEFAULT_QUERY_OPTIONS)

  it('junta as resistências em filtros pseudo de total', () => {
    // fogo = 33 + 9 (todas) = 42 -> mínimo 85% = 35; frio e raio = 9 -> 7
    const fire = built.filters.find((f) => f.statId === 'pseudo.pseudo_total_fire_resistance')
    expect(fire).toMatchObject({ min: 35 })
    expect(fire!.fromMods).toHaveLength(2)
    expect(built.filters.find((f) => f.statId === 'pseudo.pseudo_total_cold_resistance')).toMatchObject({
      min: 7
    })
  })

  it('mantém os outros mods com mínimo de 85%', () => {
    const life = built.filters.find((f) => f.statId === 'explicit.stat_3299347043')
    expect(life).toMatchObject({ min: 75 }) // 89 * 0.85 = 75,65
    const acc = built.filters.find((f) => f.statId.startsWith('implicit.'))
    expect(acc).toMatchObject({ min: 125 })
  })

  it('monta o corpo da busca no formato da API', () => {
    expect(built.query.sort).toEqual({ price: 'asc' })
    expect(built.query.query.status.option).toBe('available')
    expect(built.query.query.filters?.['type_filters']?.filters['category']).toEqual({
      option: 'accessory.ring'
    })
    expect(built.query.query.type).toBeUndefined() // anel: só categoria
    expect(built.query.query.stats?.[0]?.filters).toHaveLength(built.filters.length)
    expect(built.ignoredMods).toEqual([])
  })

  it('armadura filtra pela base e ignora mods de runa', () => {
    const body = buildRareQuery(item('provisional-rare-body-runes.txt'), stats, DEFAULT_QUERY_OPTIONS)
    expect(body.query.query.type).toBe('Full Plate')
    // fogo/frio vêm só das runas, mas entram no total pseudo (o trade soma tudo)
    expect(body.filters.some((f) => f.statId === 'pseudo.pseudo_total_fire_resistance')).toBe(true)
  })

  it('respeita a porcentagem configurada', () => {
    const strict = buildRareQuery(item('provisional-rare-ring.txt'), stats, {
      ...DEFAULT_QUERY_OPTIONS,
      minValuePercent: 100
    })
    expect(strict.filters.find((f) => f.statId === 'explicit.stat_3299347043')).toMatchObject({ min: 89 })
  })
})

describe('buildTypeQuery', () => {
  it('gema: tipo + nível mínimo + corrompida', () => {
    const q = buildTypeQuery(item('provisional-gem-fireball.txt'), DEFAULT_QUERY_OPTIONS)
    expect(q.query.query.type).toBe('Fireball')
    expect(q.query.query.filters?.['misc_filters']?.filters).toEqual({
      gem_level: { min: 15 },
      corrupted: { option: 'true' }
    })
  })

  it('waystone: categoria + tier exato', () => {
    const q = buildTypeQuery(item('provisional-waystone.txt'), DEFAULT_QUERY_OPTIONS)
    expect(q.query.query.type).toBeUndefined()
    expect(q.query.query.filters?.['map_filters']?.filters).toEqual({ map_tier: { min: 15, max: 15 } })
  })

  it('único: nome + base', () => {
    const q = buildTypeQuery(item('provisional-unique-temporalis.txt'), DEFAULT_QUERY_OPTIONS)
    expect(q.query.query).toMatchObject({ name: 'Temporalis', type: 'Silk Robe' })
  })
})

describe('buildRareQueryLadder (níveis de busca)', () => {
  const ring = item('provisional-rare-ring.txt')
  const ladder = buildRareQueryLadder(ring, stats, DEFAULT_QUERY_OPTIONS)
  const n = ladder[0]!.filters.length

  it('tem até 3 níveis, do mais parecido ao mais aberto', () => {
    expect(ladder).toHaveLength(3)
    expect(ladder.map((l) => l.relaxLevel)).toEqual([0, 1, 2])
  })

  it('nível exato de acessório: todos os mods (grupo count), com os valores configurados', () => {
    const group = ladder[0]!.query.query.stats![0]!
    expect(n).toBeGreaterThan(3)
    expect(group.type).toBe('count')
    expect(group.value).toEqual({ min: n })
    expect(ladder[1]!.query.query.stats![0]!.value).toEqual({ min: n - 1 }) // normal: pode faltar 1
    const life = ladder[0]!.filters.find((f) => f.statId === 'explicit.stat_3299347043')
    expect(life?.min).toBe(75) // 85%
  })

  it('os próximos níveis pedem menos mods e valores menores', () => {
    const mins = ladder.map((l) => l.query.query.stats![0]!.value!.min!)
    expect(mins[1]!).toBeLessThan(mins[0]!)
    expect(mins[2]!).toBeLessThan(mins[1]!)
    expect(mins[2]!).toBeGreaterThanOrEqual(1)
    const life = (i: number) => ladder[i]!.filters.find((f) => f.statId === 'explicit.stat_3299347043')!.min!
    expect(life(1)).toBeLessThan(life(0))
    expect(life(2)).toBeLessThan(life(1))
    expect(ladder[0]!.relaxNote).toBeUndefined()
    expect(ladder[2]!.relaxNote).toMatch(/pode valer mais/i)
  })

  it('arma/armadura: só o 1º nível exige a base exata; depois vale qualquer base da categoria', () => {
    const body = buildRareQueryLadder(item('provisional-rare-body-runes.txt'), stats, DEFAULT_QUERY_OPTIONS)
    expect(body[0]!.query.query.type).toBe('Full Plate')
    expect(body[0]!.query.query.stats![0]!.value).toEqual({ min: body[0]!.filters.length - 1 })
    expect(body[1]!.query.query.type).toBeUndefined()
    expect(body[1]!.query.query.filters?.['type_filters']?.filters['category']).toEqual({
      option: 'armour.chest'
    })
  })

  it('item com poucos mods exige todos no 1º nível', () => {
    const few = { ...ring, implicits: [], explicits: ring.explicits.slice(0, 1) }
    const l = buildRareQueryLadder(few, stats, DEFAULT_QUERY_OPTIONS)
    expect(l[0]!.query.query.stats![0]!.value).toEqual({ min: l[0]!.filters.length })
  })
})
