import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseItem } from '../parser/itemParser'
import exchangeFixture from './fixtures/ninja-exchange-currency.json'
import uniquesFixture from './fixtures/ninja-uniques-armour.json'
import fetchFixture from './fixtures/trade-fetch.json'
import searchFixture from './fixtures/trade-search.json'
import statsFixture from './fixtures/trade-stats-subset.json'
import { buildRates } from './currencyRates'
import type { CachedResult } from './cache'
import type { ExchangeOverview, ItemOverview, PoeNinjaClient } from './poeNinja'
import {
  exchangeTypeForStaticGroup,
  findStaticEntry,
  findUniqueLine,
  median,
  PriceChecker,
  summarizeListings,
  uniqueOverviewTypeFor
} from './priceCheck'
import { DEFAULT_QUERY_OPTIONS } from './rareQuery'
import type { TradeClient, TradeListing, TradeQuery, TradeStatGroup, TradeStaticGroup } from './trade'

const exchange = exchangeFixture as ExchangeOverview
const uniques = uniquesFixture as ItemOverview
const rates = buildRates(exchange)
const fixtureItem = (name: string) =>
  parseItem(readFileSync(join(__dirname, '..', 'parser', 'fixtures', name), 'utf8'))

const STATIC: TradeStaticGroup[] = [
  {
    id: 'Currency',
    entries: [
      { id: 'exalted', text: 'Exalted Orb' },
      { id: 'divine', text: 'Divine Orb' }
    ]
  },
  { id: 'Vaal', entries: [{ id: 'ancient-infuser', text: 'Ancient Infuser' }] }
]

describe('funções de roteamento', () => {
  it('mapeia classe de item para o tipo do poe.ninja', () => {
    expect(uniqueOverviewTypeFor('Body Armours')).toBe('UniqueArmours')
    expect(uniqueOverviewTypeFor('Rings')).toBe('UniqueAccessories')
    expect(uniqueOverviewTypeFor('Life Flasks')).toBe('UniqueFlasks')
    expect(uniqueOverviewTypeFor('Bows')).toBe('UniqueWeapons')
  })

  it('acha a currency na lista do trade e o tipo no poe.ninja', () => {
    expect(findStaticEntry('Exalted Orb', STATIC)).toEqual({ id: 'exalted', group: 'Currency' })
    expect(exchangeTypeForStaticGroup('Vaal')).toBe('Currency')
    expect(exchangeTypeForStaticGroup('Essences')).toBe('Essences')
    expect(exchangeTypeForStaticGroup('Misc')).toBeUndefined()
  })

  it('acha o único pelo nome e base (dados reais do poe.ninja)', () => {
    const line = findUniqueLine(fixtureItem('provisional-unique-temporalis.txt'), uniques.lines)
    expect(line?.name).toBe('Temporalis')
  })

  it('mediana', () => {
    expect(median([3, 1, 2])).toBe(2)
    expect(median([4, 1, 2, 3])).toBe(2.5)
    expect(median([])).toBeUndefined()
  })
})

describe('summarizeListings (anúncios reais do trade)', () => {
  it('converte, ordena e mostra os mais baratos', () => {
    const s = summarizeListings(fetchFixture.result as TradeListing[], rates)
    expect(s.shown.length).toBeGreaterThan(0)
    expect(s.shown[0]!.divine).toBeLessThanOrEqual(s.shown[s.shown.length - 1]!.divine!)
    expect(s.shown[0]!.currencyName).toMatch(/Orb/)
    expect(s.medianDivine).toBeGreaterThan(0)
  })
})

// ---- PriceChecker com clientes falsos (sem rede) ----

const cached = <T>(value: T): CachedResult<T> => ({ value, fetchedAt: 0, stale: false, fromCache: true })

function fakeDeps(totals: number[] = []) {
  const calls = { search: 0, fetch: 0 }
  const queries: TradeQuery[] = []
  const ninja = {
    getExchange: async () => cached(exchange),
    getItems: async () => cached(uniques)
  } as unknown as PoeNinjaClient
  const trade = {
    getStatic: async () => cached(STATIC),
    getStats: async () => cached(statsFixture.result as TradeStatGroup[]),
    getItems: async () =>
      cached([{ id: 'accessory', label: 'Accessories', entries: [{ type: 'Ruby Ring' }] }]),
    search: async (_league: string, query: TradeQuery) => {
      calls.search++
      queries.push(query)
      const total = totals[calls.search - 1]
      // -1 = o trade recusa a busca (HTTP 400), como acontece com alguns mods.
      if (total === -1) throw Object.assign(new Error('Invalid query'), { status: 400 })
      if (total === 0) return { ...searchFixture, total: 0, result: [] }
      return searchFixture
    },
    fetchListings: async () => {
      calls.fetch++
      return fetchFixture.result as TradeListing[]
    }
  } as unknown as TradeClient
  const checker = new PriceChecker({
    ninja,
    trade,
    getLeague: () => 'Liga Teste',
    getQueryOptions: () => DEFAULT_QUERY_OPTIONS,
    now: () => 123
  })
  return { checker, calls, queries }
}

describe('PriceChecker', () => {
  it('currency em pilha usa o poe.ninja e multiplica pela pilha', async () => {
    const { checker, calls } = fakeDeps()
    const r = await checker.check(fixtureItem('provisional-currency-exalted.txt'))
    expect(r.source).toBe('ninja-exchange')
    expect(r.stackSize).toBe(7)
    expect(r.totalDivine).toBeCloseTo(r.unitDivine! * 7)
    expect(r.unitExalted).toBeCloseTo(1, 1) // 1 Exalted vale ~1 Exalted
    expect(calls.search).toBe(0)
  })

  it('único usa o item overview do poe.ninja', async () => {
    const { checker, calls } = fakeDeps()
    const r = await checker.check(fixtureItem('provisional-unique-temporalis.txt'))
    expect(r.source).toBe('ninja-unique')
    expect(r.unitDivine).toBeGreaterThan(0)
    expect(calls.search).toBe(0)
  })

  it('raro faz exatamente 1 busca + 1 fetch e devolve link do trade', async () => {
    const { checker, calls } = fakeDeps()
    const r = await checker.check(fixtureItem('provisional-rare-ring.txt'))
    expect(r.source).toBe('trade')
    expect(calls).toEqual({ search: 1, fetch: 1 })
    expect(r.tradeUrl).toContain('/trade2/search/poe2/Liga%20Teste/')
    expect(r.filters!.length).toBeGreaterThan(0)
    expect(r.medianDivine).toBeGreaterThan(0)
  })

  it('raro sem resultado NÃO busca de novo sozinho: 1 busca por item', async () => {
    const { checker, calls } = fakeDeps([0])
    const r = await checker.check(fixtureItem('provisional-rare-ring.txt'))
    expect(calls).toEqual({ search: 1, fetch: 0 })
    expect(r.totalListings).toBe(0)
    expect(r.searchLevel).toBe(1) // começa no meio-termo
    expect(r.notes.join(' ')).toMatch(/Mais aberto/)
  })

  it('os botões escolhem o nível, e cada um gasta 1 busca', async () => {
    const { checker, calls, queries } = fakeDeps()
    const ring = fixtureItem('provisional-rare-ring.txt')
    const mid = await checker.check(ring)
    const open = await checker.check(ring, 2)
    const exact = await checker.check(ring, 0)
    expect(calls.search).toBe(3)
    expect([mid, open, exact].map((r) => r.searchLevel)).toEqual([1, 2, 0])
    const need = queries.map((q) => q.query.stats![0]!.value!.min!)
    expect(need[1]!).toBeLessThan(need[0]!)
    expect(need[2]!).toBeGreaterThan(need[0]!)
  })

  it('já na busca mais aberta e sem resultado, não sugere abrir mais', async () => {
    const { checker } = fakeDeps([0])
    const r = await checker.check(fixtureItem('provisional-rare-ring.txt'), 2)
    expect(r.notes.join(' ')).toMatch(/nem com a busca mais aberta/)
  })

  it('filtros marcados pelo usuário: 1 busca, só com eles', async () => {
    const { checker, calls, queries } = fakeDeps()
    const ring = fixtureItem('provisional-rare-ring.txt')
    const auto = await checker.check(ring)
    const mods = auto.editable!.filter((f) => f.group === 'mod')
    const choices = auto.editable!.map((f) => ({ id: f.id, enabled: f.id === mods[0]!.id, min: f.min }))
    const r = await checker.check(ring, 1, choices)
    expect(calls.search).toBe(2)
    expect(queries[1]!.query.stats![0]).toMatchObject({ type: 'and' })
    expect(queries[1]!.query.stats![0]!.filters).toHaveLength(1)
    expect(r.custom).toBe(true)
    expect(r.searchLevel).toBeUndefined()
    expect(r.editable!.filter((f) => f.enabled)).toHaveLength(1)
  })

  it('se o trade recusa a busca, mostra o erro sem gastar outra', async () => {
    const { checker, calls } = fakeDeps([-1])
    await expect(checker.check(fixtureItem('provisional-rare-ring.txt'))).rejects.toMatchObject({
      status: 400
    })
    expect(calls.search).toBe(1)
  })

  it('item sem níveis de busca (poe.ninja) não mostra os botões', async () => {
    const { checker } = fakeDeps()
    const r = await checker.check(fixtureItem('provisional-unique-temporalis.txt'))
    expect(r.searchLevel).toBeUndefined()
  })

  it('raro não identificado não gasta busca', async () => {
    const { checker, calls } = fakeDeps()
    const r = await checker.check(fixtureItem('provisional-unidentified.txt'))
    expect(r.source).toBe('none')
    expect(calls.search).toBe(0)
    expect(r.notes[0]).toMatch(/não identificado/)
  })
})
