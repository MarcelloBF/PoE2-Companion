/**
 * Testes da Fase 5 (escritos antes do código). Dados reais da poe2wiki (patch 1.0.0c):
 * fixtures/ring.json = Gold Ring, os mods que podem aparecer em anel e algumas essências.
 */
import { describe, expect, it } from 'vitest'
import rulesJson from '../data/crafting/currency-rules.json'
import type { CraftItem, CraftTarget, CurrencyRulesFile, ModsFile } from '../shared/crafting'
import { DEFAULT_WEIGHT } from '../shared/crafting'
import ring from './fixtures/ring.json'
import { buildModsFile, cleanWikiText, parseEssence } from './importer'
import { buildPool, canSpawn, createCraftData, tierOf } from './modPool'
import { stepOdds, targetsStatus } from './odds'
import { candidatePaths } from './pathPlanner'
import { simulatePath } from './simulate'
import { itemFromParsed, modTemplates } from './itemMatch'
import { CraftJournal } from './journal'
import { recommendCrafts } from './recommender'
import { openDatabase } from '../services/db'
import { parseItem } from '../parser/itemParser'

const file = ring as unknown as ModsFile
const rules = rulesJson as unknown as CurrencyRulesFile
const data = createCraftData(file)
const base = data.base('Gold Ring')!
const mod = (id: string) => data.mod(id)!

const rare = (ids: string[], itemLevel = 82): CraftItem => ({
  base: 'Gold Ring',
  itemLevel,
  rarity: 'rare',
  mods: ids.map((modId) => ({ modId }))
})
const fireT2: CraftTarget = { family: 'FireResistance', maxTier: 2, required: true }

describe('importador da poe2wiki', () => {
  it('limpa a marcação da wiki', () => {
    expect(cleanWikiText('Upgrades a [[Magic]] item&lt;br&gt;Armour: +(1-2)% to [[Fire]]')).toBe(
      'Upgrades a Magic item\nArmour: +(1-2)% to Fire'
    )
  })

  it('monta o mods.json a partir das linhas da Cargo (formato real da resposta)', () => {
    const out = buildModsFile(
      {
        mods: [
          {
            page: 'Modifier:FireResist7',
            id: 'FireResist7',
            name: 'of Magma',
            'mod groups': 'FireResistance',
            'mod type': 'FireResistance',
            'generation type': '2',
            'required level': '71',
            'stat text raw': '+(36-40)% to Fire Resistance',
            tags: 'elemental_resistance,fire_resistance,elemental,fire,resistance'
          },
          { page: 'Modifier:X', id: 'Implicit', 'generation type': '3', 'required level': '1' }
        ],
        stats: [
          { page: 'Modifier:FireResist7', stat: 'base_fire_damage_resistance_%', min: '36', max: '40' }
        ],
        weights: [
          { page: 'Modifier:FireResist7', ordinal: '2', tag: 'ring', value: '1' },
          { page: 'Modifier:FireResist7', ordinal: '1', tag: 'armour', value: '1' }
        ],
        bases: [{ name: 'Gold Ring', 'class id': 'Ring', tags: 'ring,default', 'drop level': '40' }],
        essences: [],
        version: { version: '1.0.0c', 'release date': '2026-12-16 00:00:00' }
      },
      '2026-12-20T00:00:00Z'
    )
    expect(out.dataVersion.patch).toBe('1.0.0c')
    expect(out.dataVersion.patchDate).toBe('2026-12-16')
    expect(out.mods).toHaveLength(1) // implícito (generation 3) fica fora
    const m = out.mods[0]!
    expect(m).toMatchObject({ id: 'FireResist7', affix: 'suffix', family: 'FireResistance', level: 71 })
    expect(m.stats).toEqual([{ id: 'base_fire_damage_resistance_%', min: 36, max: 40 }])
    expect(m.spawn.map((s) => s.tag)).toEqual(['armour', 'ring']) // na ordem da wiki
  })

  it('lê a essência: modo, classes de item e o mod garantido', () => {
    const e = parseEssence(
      'Essence of Insulation',
      'Upgrades a Magic item to a Rare item, adding a guaranteed modifier&lt;br&gt;Armour, Belt or Jewellery: +(21-25)% to Fire Resistance',
      new Map([['+(21-25)% to Fire Resistance', 'FireResist4']])
    )!
    expect(e.mode).toBe('magicToRare')
    expect(e.grade).toBe('normal')
    expect(e.outcomes[0]!.modId).toBe('FireResist4')
    expect(e.outcomes[0]!.itemClasses).toEqual(expect.arrayContaining(['Ring', 'Amulet', 'Belt', 'Helmet']))
  })
})

describe('pool de mods', () => {
  it('sabe quais mods podem aparecer na base (pela tag da wiki)', () => {
    expect(canSpawn(mod('FireResist8'), base)).toBe(true)
    const notOnRing = file.mods.find((m) => m.family === 'IncreasedLife' && !canSpawn(m, base))
    expect(notOnRing).toBeDefined()
  })

  it('conta os tiers dentro da família (1 = melhor para a base)', () => {
    expect(tierOf(data, base, mod('FireResist8'))).toBe(1)
    expect(tierOf(data, base, mod('FireResist1'))).toBe(8)
  })

  it('pesos iguais por padrão: a chance de cada mod disponível é 1/N', () => {
    const pool = buildPool(data, rules, rare([]))
    const available = pool.entries.filter((e) => !e.blocked)
    expect(available.length).toBeGreaterThan(100)
    expect(available[0]!.weight).toBe(DEFAULT_WEIGHT)
    expect(available[0]!.chance).toBeCloseTo(1 / available.length, 10)
  })

  it('bloqueia o grupo que já existe e o lado cheio', () => {
    const lifePrefix = file.mods.find((m) => m.family === 'IncreasedLife' && canSpawn(m, base))!
    const magic: CraftItem = {
      base: 'Gold Ring',
      itemLevel: 82,
      rarity: 'magic',
      mods: [{ modId: lifePrefix.id }, { modId: 'FireResist3' }]
    }
    const pool = buildPool(data, rules, magic)
    expect(pool.open).toEqual({ prefix: 0, suffix: 0 })
    const fire = pool.entries.filter((e) => e.mod.family === 'FireResistance')
    expect(fire.every((e) => e.blocked)).toBe(true)
    expect(fire[0]!.blocked).toMatch(/grupo|sufixos cheios/)
  })

  it('respeita o item level', () => {
    const pool = buildPool(data, rules, rare([], 50))
    const f7 = pool.entries.find((e) => e.mod.id === 'FireResist7')!
    expect(f7.blocked).toMatch(/item level/)
  })

  it('Greater/Perfect: nível mínimo, mas o tier mais alto de família baixa continua possível', () => {
    const pool = buildPool(data, rules, rare([]), { minModLevel: 50 })
    expect(pool.entries.find((e) => e.mod.id === 'FireResist1')!.blocked).toMatch(/nível mínimo/)
    expect(pool.entries.find((e) => e.mod.id === 'FireResist8')!.blocked).toBeUndefined()
    const light = pool.entries.filter((e) => e.mod.family === 'LightRadiusAndManaRegeneration')
    const top = light.reduce((a, b) => (a.mod.level > b.mod.level ? a : b))
    expect(top.blocked).toBeUndefined()
  })

  it('sobrescrita do usuário muda o peso (peso 0 tira o mod do pool)', () => {
    const custom = createCraftData(file, { weights: { FireResist8: 0, FireResist7: 3000 } })
    const pool = buildPool(custom, rules, rare([]))
    expect(pool.entries.find((e) => e.mod.id === 'FireResist8')!.blocked).toMatch(/peso 0/)
    expect(pool.entries.find((e) => e.mod.id === 'FireResist7')!.weight).toBe(3000)
  })
})

describe('calculadora de passo', () => {
  const lifes = file.mods.filter((m) => m.family === 'IncreasedLife' && canSpawn(m, base))
  const mana = file.mods.filter((m) => m.family === 'IncreasedMana' && canSpawn(m, base))
  const evasion = file.mods.filter((m) => m.family === 'EvasionRating' && canSpawn(m, base))
  const twoPrefixes = [lifes[0]!.id, mana[0]!.id]

  it('Exalted: chance = peso dos mods desejados / peso total, com explicação', () => {
    const item = rare(twoPrefixes)
    const r = stepOdds(data, rules, item, [fireT2], { currency: 'Exalted Orb' })
    const pool = buildPool(data, rules, item)
    const avail = pool.entries.filter((e) => !e.blocked)
    expect(r.applicable).toBe(true)
    expect(r.pHit).toBeCloseTo(2 / avail.length, 10) // FireResist8 + FireResist7
    expect(r.expectedTries).toBeCloseTo(avail.length / 2, 6)
    expect(r.explanation.join(' ')).toMatch(/peso/)
    expect(r.explanation.join(' ')).toMatch(/estimativa/)
  })

  it('omen de sufixo concentra a chance', () => {
    const item = rare(twoPrefixes)
    const plain = stepOdds(data, rules, item, [fireT2], { currency: 'Exalted Orb' })
    const dextral = stepOdds(data, rules, item, [fireT2], {
      currency: 'Exalted Orb',
      omens: ['Omen of Dextral Exaltation']
    })
    expect(dextral.pHit).toBeGreaterThan(plain.pHit)
  })

  it('chance de estragar: o último slot do lado que eu preciso vai para um mod inútil', () => {
    const item = rare([...twoPrefixes, evasion[0]!.id, 'ColdResist1', 'LightningResist1'])
    const r = stepOdds(data, rules, item, [fireT2], { currency: 'Exalted Orb' })
    expect(r.pBrick).toBeCloseTo(1 - r.pHit, 10)
  })

  it('não se aplica: Exalted em item mágico', () => {
    const magic: CraftItem = { base: 'Gold Ring', itemLevel: 82, rarity: 'magic', mods: [] }
    const r = stepOdds(data, rules, magic, [fireT2], { currency: 'Exalted Orb' })
    expect(r.applicable).toBe(false)
    expect(r.reason).toMatch(/raro/)
  })

  it('Chaos: pode tirar um mod que eu queria', () => {
    const item = rare([...twoPrefixes, 'FireResist8'])
    const r = stepOdds(data, rules, item, [fireT2], { currency: 'Chaos Orb' })
    expect(r.pLoseDesired).toBeCloseTo(1 / 3, 10)
  })

  it('Essence: mod garantido, mas o tier depende da essência', () => {
    const magic: CraftItem = { base: 'Gold Ring', itemLevel: 82, rarity: 'magic', mods: [] }
    const ok = stepOdds(data, rules, magic, [{ family: 'FireResistance', maxTier: 5, required: true }], {
      currency: 'Essence of Insulation'
    })
    expect(ok.pHit).toBe(1)
    const tooHigh = stepOdds(data, rules, magic, [fireT2], { currency: 'Essence of Insulation' })
    expect(tooHigh.pHit).toBe(0)
    expect(tooHigh.explanation.join(' ')).toMatch(/tier/)
  })

  it('custo esperado em Exalted com os preços informados', () => {
    const item = rare(twoPrefixes)
    const r = stepOdds(data, rules, item, [fireT2], { currency: 'Exalted Orb' }, { 'Exalted Orb': 1 })
    expect(r.expectedCostExalted).toBeCloseTo(r.expectedTries!, 6)
  })

  it('status dos objetivos', () => {
    const s = targetsStatus(data, rare(['FireResist7']), [
      fireT2,
      { family: 'ColdResistance', maxTier: 3, required: false }
    ])
    expect(s.map((x) => x.met)).toEqual([true, false])
  })
})

describe('caminhos e simulação (Monte Carlo)', () => {
  const prices = {
    'Orb of Transmutation': 0.1,
    'Orb of Augmentation': 0.1,
    'Regal Orb': 0.5,
    'Exalted Orb': 1,
    'Orb of Annulment': 5,
    'Orb of Alchemy': 0.5,
    'Chaos Orb': 2,
    'Essence of Insulation': 3,
    'Omen of Dextral Exaltation': 10
  }
  const normal: CraftItem = { base: 'Gold Ring', itemLevel: 82, rarity: 'normal', mods: [] }

  it('gera caminhos a partir das regras (inclui essência quando ela cobre o objetivo)', () => {
    const paths = candidatePaths(data, rules, normal, [
      { family: 'FireResistance', maxTier: 5, required: true }
    ])
    expect(paths.map((p) => p.kind)).toEqual(expect.arrayContaining(['slam', 'essence']))
    expect(paths.find((p) => p.kind === 'essence')!.essence).toBe('Essence of Insulation')
  })

  it('essência que já garante o objetivo: 100% de sucesso e custo fixo', () => {
    const path = candidatePaths(data, rules, normal, [
      { family: 'FireResistance', maxTier: 5, required: true }
    ]).find((p) => p.kind === 'essence')!
    const r = simulatePath(
      data,
      rules,
      normal,
      [{ family: 'FireResistance', maxTier: 5, required: true }],
      path,
      {
        runs: 500,
        seed: 1,
        prices
      }
    )
    expect(r.successRate).toBe(1)
    expect(r.medianCost).toBeCloseTo(0.1 + 3, 6) // Transmutation + Essence
  })

  it('é reproduzível com a mesma semente e dá números coerentes', () => {
    const targets: CraftTarget[] = [{ family: 'FireResistance', maxTier: 8, required: true }]
    const path = candidatePaths(data, rules, normal, targets).find((p) => p.kind === 'slam')!
    const a = simulatePath(data, rules, normal, targets, path, { runs: 2000, seed: 42, prices })
    const b = simulatePath(data, rules, normal, targets, path, { runs: 2000, seed: 42, prices })
    expect(a).toEqual(b)
    expect(a.successRate).toBeGreaterThan(0.2)
    expect(a.successRate).toBeLessThanOrEqual(1)
    expect(a.medianCost).toBeLessThanOrEqual(a.p90Cost)
    expect(a.histogram.reduce((s, h) => s + h.count, 0)).toBe(2000)
  })
})

describe('item copiado do jogo (Ctrl+C)', () => {
  it('texto da wiki vira o mesmo template do parser', () => {
    expect(modTemplates('+(41-45)% to Fire Resistance')).toEqual(['#% to Fire Resistance'])
    expect(modTemplates('+(80-99) to maximum Life')).toEqual(['# to maximum Life'])
  })

  it('reconhece os mods do item pelos valores (escolhe o tier certo)', () => {
    const text = [
      'Item Class: Rings',
      'Rarity: Rare',
      'Doom Loop',
      'Gold Ring',
      '--------',
      'Item Level: 82',
      '--------',
      '+43% to Fire Resistance',
      '+22% to Cold Resistance',
      ''
    ].join('\n')
    const parsed = parseItem(text)!
    const r = itemFromParsed(data, parsed)
    expect(r.item.rarity).toBe('rare')
    expect(r.item.itemLevel).toBe(82)
    expect(r.item.mods.map((m) => m.modId)).toContain('FireResist8')
    expect(r.unmatched).toEqual([])
  })
})

describe('diário de craft', () => {
  it('guarda o que foi usado e compara com o esperado', () => {
    const journal = new CraftJournal(openDatabase(':memory:'))
    journal.add({
      base: 'Gold Ring',
      pathTitle: 'Essence + Exalted',
      targets: [fireT2],
      expectedCostExalted: 20,
      actualCostExalted: 30,
      usage: { 'Exalted Orb': 12 },
      success: true,
      dataPatch: '1.0.0c'
    })
    journal.add({
      base: 'Gold Ring',
      pathTitle: 'Essence + Exalted',
      targets: [fireT2],
      expectedCostExalted: 20,
      actualCostExalted: 10,
      usage: { 'Exalted Orb': 4 },
      success: false,
      dataPatch: '1.0.0c'
    })
    const list = journal.list()
    expect(list).toHaveLength(2)
    expect(list[0]!.usage).toEqual({ 'Exalted Orb': 4 })
    const s = journal.summary()
    expect(s.count).toBe(2)
    expect(s.successRate).toBe(0.5)
    expect(s.ratio).toBeCloseTo(40 / 40, 6)
    journal.remove(list[0]!.id)
    expect(journal.list()).toHaveLength(1)
  })
})

describe('o que eu devo craftar?', () => {
  it('escolhe os mods da build que existem na base e ordena por ganho por Divine', () => {
    const recs = recommendCrafts(data, rules, {
      profile: {
        buildId: 1,
        buildName: 'Teste',
        edited: false,
        updatedAt: 0,
        weights: [
          { template: '# to maximum Life', label: 'Vida', weight: 2 },
          { template: '#% to Fire Resistance', label: 'Res. fogo', weight: 1, cap: 75 },
          { template: '#% increased Spell Damage', label: 'Dano de feitiço', weight: 1 }
        ]
      },
      slots: [{ slot: 'Ring 1', base: 'Gold Ring', itemLevel: 82 }],
      prices: { 'Orb of Transmutation': 0.1, 'Orb of Augmentation': 0.1, 'Regal Orb': 0.5, 'Exalted Orb': 1 },
      exaltedPerDivine: 300,
      runs: 300,
      seed: 7
    })
    expect(recs).toHaveLength(1)
    const r = recs[0]!
    expect(r.targets.map((t) => t.family).sort()).toEqual(['FireResistance', 'IncreasedLife'])
    expect(r.gainSource).toBe('estimativa aproximada')
    expect(r.best).toBeDefined()
    expect(r.options.length).toBeGreaterThan(1)
    // ordenado por ganho por Divine
    const g = r.options.map((o) => o.gainPerDivine)
    expect([...g].sort((a, b) => b - a)).toEqual(g)
  })
})
