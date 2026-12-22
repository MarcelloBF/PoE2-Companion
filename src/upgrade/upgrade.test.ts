import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parsePobXml } from '../build/pobXml'
import { generateProfile } from '../build/profile'
import type { ImportedBuild } from '../build/types'
import { buildRates } from '../services/currencyRates'
import type { TradeListing, TradeQuery, TradeStatGroup } from '../services/trade'
import { StatIndex } from '../services/tradeStats'
import exchangeFixture from '../services/fixtures/ninja-exchange-currency.json'
import type { ExchangeOverview } from '../services/poeNinja'
import { UpgradeAgent, type UpgradeTrade } from './agent'
import { diffItems, estimateStats, listingToPobText, meetsRequirements } from './evaluate'
import { detectNeeds, needContribution } from './needs'
import { buildUpgradeQuery, relaxPlans, type UpgradePlan } from './query'
import { rankSlots } from './swapCost'
import statsFixture from './fixtures/trade-stats-upgrade.json'
import { parsePobItem } from '../build/pobItem'

const stats = new StatIndex(statsFixture.result as TradeStatGroup[])
const character: ImportedBuild = parsePobXml(
  readFileSync(join(__dirname, 'fixtures', 'character.xml'), 'utf8'),
  'Teste'
)
const reference: ImportedBuild = parsePobXml(
  readFileSync(join(__dirname, '..', 'build', 'fixtures', 'provisional-reference.xml'), 'utf8'),
  'Ref'
)
const profile = generateProfile(reference, 1)
const rates = buildRates(exchangeFixture as unknown as ExchangeOverview)
const item = (slot: string) => character.slots.find((s) => s.slot === slot)!.item!

describe('necessidade', () => {
  it('detecta resistência abaixo do cap e atributo faltando', () => {
    const needs = detectNeeds(character, reference)
    expect(needs[0]!.need).toEqual({ kind: 'fire-res', amount: 23 })
    expect(needs[0]!.title).toMatch(/fogo: 52% \/ faltam 23%/)
    // Int 190 de 210 exigidos
    expect(needs.find((n) => n.need.kind === 'int')?.need.amount).toBe(20)
    // Frio e raio estão no cap: não aparecem
    expect(needs.some((n) => n.need.kind === 'cold-res')).toBe(false)
  })

  it('soma o quanto um item dá para a necessidade (inclui "todas" e duplas)', () => {
    const ring = parsePobItem(
      'Rarity: RARE\nX\nRuby Ring\nImplicits: 1\n+10% to Fire Resistance\n+8% to all Elemental Resistances\n+12% to Fire and Cold Resistances'
    )
    expect(needContribution('fire-res', ring)).toBe(30)
    expect(needContribution('cold-res', ring)).toBe(20)
    expect(needContribution('all-res', ring)).toBe(8 * 3 + 10 + 24)
    expect(needContribution('dex', item('Amulet'))).toBe(18)
  })
})

describe('custo de troca', () => {
  const slots = rankSlots({ need: { kind: 'fire-res', amount: 23 }, character, profile, keepPercent: 90 })

  it('só considera slots onde resistência aparece e ordena do menor custo', () => {
    expect(slots.map((s) => s.slot)).not.toContain('Weapon 1')
    // Slots vazios (luvas, cinto, armadura) custam 0 e vêm primeiro
    expect(slots.slice(0, 3).map((s) => s.cost)).toEqual([0, 0, 0])
    const ring2 = slots.find((s) => s.slot === 'Ring 2')!
    const ring1 = slots.find((s) => s.slot === 'Ring 1')!
    expect(ring2.cost).toBeLessThan(ring1.cost)
    expect(slots.indexOf(ring2)).toBeLessThan(slots.indexOf(ring1))
  })

  it('explica em português o que se perde', () => {
    const ring2 = slots.find((s) => s.slot === 'Ring 2')!
    expect(ring2.reasoning).toMatch(/^trocar o Anel 2 perde só/)
    expect(ring2.dropped.join(' ')).toMatch(/40/)
    // O novo anel precisa repor os 12% de fogo do atual
    expect(ring2.needOnItem).toBe(12)
  })

  it('mantém mods importantes do perfil e protege resistências no cap', () => {
    const ring1 = slots.find((s) => s.slot === 'Ring 1')!
    const keep = Object.fromEntries(ring1.keep.map((k) => [k.template, k]))
    expect(keep['# to maximum Life']?.min).toBe(76) // 90% de 85
    // Frio 75 - 25 do anel < cap: o anel precisa manter a resistência a frio
    expect(keep['#% to Cold Resistance']?.reason).toMatch(/frio/)
    expect(ring1.reasoning).toMatch(/precisa manter/)
  })

  it('itens únicos custam mais para trocar', () => {
    const boots = slots.find((s) => s.slot === 'Boots')!
    expect(boots.unique).toBe(true)
    expect(boots.reasoning).toMatch(/único/)
    expect(slots.at(-1)!.slot).toBe('Boots')
  })
})

function planFor(slot: string, extra: Partial<UpgradePlan> = {}): UpgradePlan {
  const slots = rankSlots({ need: { kind: 'fire-res', amount: 23 }, character, profile, keepPercent: 90 })
  const s = slots.find((x) => x.slot === slot)!
  return {
    slot: s,
    itemClass: 'Rings',
    currentItem: character.slots.find((x) => x.slot === slot)?.item,
    need: { kind: 'fire-res', amount: 23 },
    gainMin: 23 + s.needOnItem,
    requirements: { level: 78, str: 40, dex: 62, int: 190 },
    status: 'online',
    relaxed: [],
    ...extra
  }
}

describe('busca no trade', () => {
  it('pede o que falta (pseudo total), mantém os mods e respeita requisitos', () => {
    const { query, filters } = buildUpgradeQuery(planFor('Ring 1'), stats)
    const and = query.query.stats!.find((g) => g.type === 'and')!
    const fire = and.filters.find((f) => f.id === 'pseudo.pseudo_total_fire_resistance')!
    expect(fire.value?.min).toBe(23)
    expect(and.filters.find((f) => f.id === 'pseudo.pseudo_total_life')?.value?.min).toBe(76)
    expect(and.filters.find((f) => f.id === 'pseudo.pseudo_total_cold_resistance')?.value?.min).toBe(22)
    expect(query.query.filters!['type_filters']!.filters['category']).toEqual({ option: 'accessory.ring' })
    // Atributos ficam fora do filtro: a API descarta itens sem o requisito (conferido na API real)
    expect(query.query.filters!['req_filters']!.filters).toEqual({ lvl: { max: 78 } })
    expect(query.query.status.option).toBe('online')
    expect(query.sort).toEqual({ price: 'asc' })
    expect(filters.find((f) => f.kind === 'gain')!.label).toMatch(/fogo.*≥ 23/)
  })

  it('orçamento vira preço máximo em Exalted', () => {
    const { query, filters } = buildUpgradeQuery(planFor('Ring 2', { budgetExalted: 30 }), stats)
    expect(query.query.filters!['trade_filters']!.filters['price']).toEqual({ max: 30 })
    expect(filters.some((f) => f.kind === 'budget')).toBe(true)
  })

  it('"mais dano" usa soma ponderada com os pesos do perfil', () => {
    const plan = planFor('Amulet', {
      itemClass: 'Amulets',
      need: { kind: 'damage' },
      gainMin: 0,
      weights: [
        { template: '#% increased Spell Damage', label: 'dano de feitiço', weight: 2 },
        { template: '# to Level of all Spell Skills', label: 'nível de feitiços', weight: 10 },
        { template: 'mod que não existe no trade', label: '?', weight: 1 }
      ]
    })
    const { query } = buildUpgradeQuery(plan, stats)
    const weight = query.query.stats!.find((g) => g.type === 'weight')!
    expect(weight.filters).toHaveLength(2)
    expect(weight.filters[0]!.value?.weight).toBe(2)
    // O item atual tem +1 nível (peso 10): o novo precisa somar mais que isso
    expect(weight.value?.min).toBeGreaterThan(10)
  })

  it('relaxa em etapas: primeiro os mínimos, depois o mod menos importante', () => {
    const plans = relaxPlans(planFor('Ring 1'))
    expect(plans[0]!.relaxed).toEqual([])
    expect(plans[1]!.relaxed[0]).toMatch(/mínimos .* 70%/)
    expect(plans[1]!.slot.keep.find((k) => k.template === '# to maximum Life')!.min).toBe(59)
    expect(plans[2]!.relaxed.at(-1)).toMatch(/^sem /)
    expect(plans[2]!.slot.keep.length).toBe(plans[1]!.slot.keep.length - 1)
    // Termina quando não há mais o que relaxar
    expect(plans.at(-1)!.slot.keep).toHaveLength(0)
  })
})

const listing = (
  over: Partial<TradeListing['item']>,
  amount: number,
  currency = 'exalted'
): TradeListing => ({
  id: `id-${amount}-${currency}`,
  listing: {
    indexed: '2026-12-20T00:00:00Z',
    price: { type: '~price', amount, currency },
    account: { name: 'x' },
    whisper: `@x quero comprar por ${amount} ${currency}`
  },
  item: {
    name: 'Glyph Whorl',
    typeLine: 'Emerald Ring',
    baseType: 'Emerald Ring',
    rarity: 'Rare',
    ilvl: 71,
    implicitMods: [{ description: '+148 to [Accuracy|Accuracy] Rating' }],
    explicitMods: [
      { description: '+89 to maximum Life' },
      { description: '+9% to all [ElementalDamage|Elemental] [Resistances]' },
      { description: '+33% to [Resistances|Fire Resistance]' }
    ],
    ...over
  }
})

describe('avaliação dos itens', () => {
  const next = parsePobItem(listingToPobText(listing({}, 1)))

  it('converte o anúncio para o texto do PoB', () => {
    const text = listingToPobText(listing({}, 1))
    expect(text).toMatch(/^Rarity: RARE\nGlyph Whorl\nEmerald Ring\nItem Level: 71\nImplicits: 1\n/)
    expect(next.explicits.map((m) => m.template)).toContain('#% to all Elemental Resistances')
  })

  it('confere os atributos exigidos depois da busca', () => {
    const req = (name: string, v: string) => ({ name, values: [[v, 0]] })
    const needsInt = listing({ requirements: [req('Level', '60'), req('[Intelligence|Int]', '150')] }, 1)
    expect(meetsRequirements(needsInt, { level: 78, int: 190 })).toBe(true)
    expect(meetsRequirements(needsInt, { level: 78, int: 100 })).toBe(false)
    expect(meetsRequirements(listing({}, 1), { level: 78, str: 0, dex: 0, int: 0 })).toBe(true)
  })

  it('lista o que ganho e o que perco', () => {
    const d = diffItems(item('Ring 2'), next, (m) => m.text)
    expect(d.gained).toContain('+89 to maximum Life')
    expect(d.lost).toContain('+40 to maximum Mana')
    expect(d.lost.join()).not.toMatch(/Fire/)
  })

  it('estima o painel de status com o item novo', () => {
    const changes = estimateStats(character.stats, item('Ring 2'), next)
    const fire = changes.find((c) => c.key === 'FireResist')!
    expect(fire).toMatchObject({ before: 52, after: 75 }) // 52 - 12 + 42 = 82 -> cap 75
    expect(changes.find((c) => c.key === 'Life')).toMatchObject({ before: 1450, after: 1539 })
    expect(changes.find((c) => c.key === 'Mana')).toMatchObject({ before: 1100, after: 1060 })
    expect(changes.some((c) => c.key === 'ColdResist')).toBe(false) // já no cap, continua
  })
})

describe('agente', () => {
  class FakeTrade implements UpgradeTrade {
    searches: TradeQuery[] = []
    constructor(private readonly totals: number[]) {}
    async search(_league: string, query: TradeQuery) {
      const total = this.totals[this.searches.length] ?? 0
      this.searches.push(query)
      return {
        id: `q${this.searches.length}`,
        total,
        result: Array.from({ length: total }, (_, i) => `r${i}`)
      }
    }
    async fetchListings(ids: string[]) {
      return ids
        .slice(0, 10)
        .map((_, i) =>
          listing({ name: `Item ${i}` }, [5, 1, 3, 2, 8, 4, 9][i] ?? 10, i === 1 ? 'divine' : 'exalted')
        )
    }
  }

  const agent = (trade: UpgradeTrade, maxSearches = 3) =>
    new UpgradeAgent({
      trade,
      getStats: async () => stats,
      getRates: async () => rates,
      getLeague: () => 'Liga',
      translate: (m) => m.text,
      settings: () => ({ maxSearches, keepPercent: 90, status: 'online' })
    })

  it('busca no slot de menor custo e devolve os 5 mais baratos', async () => {
    const trade = new FakeTrade([7])
    const res = await agent(trade).run({ need: { kind: 'fire-res', amount: 23 } }, character, profile)
    expect(trade.searches).toHaveLength(1)
    expect(res.slot?.cost).toBe(0)
    expect(res.candidates).toHaveLength(5)
    const ex = res.candidates.map((c) => c.price.exalted!)
    expect([...ex].sort((a, b) => a - b)).toEqual(ex)
    expect(res.candidates[0]!.statsSource).toBe('estimate')
    expect(res.tradeUrl).toContain('/trade2/search/poe2/Liga/q1')
  })

  it('relaxa quando não acha nada e para no limite de buscas', async () => {
    const trade = new FakeTrade([0, 0, 0, 0, 0])
    const res = await agent(trade, 3).run(
      { need: { kind: 'fire-res', amount: 23 }, slot: 'Ring 1' },
      character,
      profile
    )
    expect(trade.searches).toHaveLength(3)
    expect(res.searchesUsed).toBe(3)
    expect(res.attempts[1]!.relaxed.length).toBeGreaterThan(0)
    expect(res.candidates).toHaveLength(0)
    expect(res.notes.join(' ')).toMatch(/limite de 3 buscas/)
  })

  it('usa o PoB para o ganho quando disponível', async () => {
    const trade = new FakeTrade([2])
    const a = new UpgradeAgent({
      trade,
      getStats: async () => stats,
      getRates: async () => rates,
      getLeague: () => 'Liga',
      translate: (m) => m.text,
      settings: () => ({ maxSearches: 3, keepPercent: 90, status: 'online' }),
      pobSwap: async () => ({
        before: { Life: 1450, CombinedDPS: 1000 },
        after: { Life: 1500, CombinedDPS: 1000 }
      })
    })
    const res = await a.run({ need: { kind: 'fire-res', amount: 23 }, slot: 'Ring 2' }, character, profile)
    expect(res.candidates[0]!.statsSource).toBe('pob')
    expect(res.candidates[0]!.stats).toEqual([{ key: 'Life', label: 'Vida', before: 1450, after: 1500 }])
  })
})

describe('histórico', () => {
  it('salva e lê o pedido com o resultado', async () => {
    const { openDatabase } = await import('../services/db')
    const { UpgradeHistoryStore } = await import('./historyStore')
    const store = new UpgradeHistoryStore(openDatabase(':memory:'))
    const result = {
      request: { need: { kind: 'fire-res', amount: 23 } },
      needLabel: 'Resistência a fogo +23%',
      slots: [],
      attempts: [],
      searchesUsed: 1,
      maxSearches: 3,
      candidates: [],
      notes: [],
      createdAt: 1000
    } as const
    const id = store.save('Liga', { ...result, slots: [], attempts: [], candidates: [], notes: [] })
    expect(store.list()).toEqual([
      {
        id,
        createdAt: 1000,
        title: 'Resistência a fogo +23%',
        found: 0,
        slot: undefined,
        cheapestExalted: undefined
      }
    ])
    expect(store.get(id)?.needLabel).toBe('Resistência a fogo +23%')
  })
})
