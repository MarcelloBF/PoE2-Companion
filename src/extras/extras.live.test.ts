/**
 * Fase 6 contra as APIs REAIS. Não roda no `npm test` normal.
 * Para rodar:   $env:LIVE=1; npx vitest run src/extras/extras.live.test.ts
 * Requisições: lista de ligas + 2 consultas ao poe.ninja + 1 busca e 1 fetch no trade.
 */
import { describe, expect, it } from 'vitest'
import { Cache } from '../services/cache'
import { buildRates } from '../services/currencyRates'
import { openDatabase } from '../services/db'
import { HttpClient } from '../services/http'
import { PoeNinjaClient } from '../services/poeNinja'
import { summarizeListings } from '../services/priceCheck'
import { RateLimiter } from '../services/rateLimiter'
import { TradeClient, type TradeQuery } from '../services/trade'
import { convert, currencyOptions } from './converter'
import { buildLootList, filterSnippet } from './loot'
import { buildNameQuery, evaluateWish } from './wishlist'

const LIVE = process.env['LIVE'] === '1'

describe.skipIf(!LIVE)('extras com APIs reais', () => {
  const cache = new Cache(openDatabase(':memory:'))
  const http = new HttpClient({
    appVersion: '0.1.0-test',
    getContact: () => process.env['POE_CONTACT'] ?? ''
  })
  const ninja = new PoeNinjaClient(http, cache, () => 20 * 60_000)
  const trade = new TradeClient(http, cache, new RateLimiter())

  it('conversor, lista do chão e wishlist', { timeout: 60_000 }, async () => {
    const league = (await ninja.getLeagues()).value[0]!.id
    const currency = (await ninja.getExchange(league, 'Currency')).value
    const rates = buildRates(currency)
    const opts = currencyOptions(rates)
    const r = convert(opts, 1, 'divine', 'exalted')!
    console.log('CONV', league, r.rateText, opts.length, 'currencies')
    expect(r.result).toBeGreaterThan(1)

    const uniques = (await ninja.getItems(league, 'UniqueAccessories')).value
    const rows = buildLootList({
      exchanges: [{ type: 'Currency', overview: currency }],
      uniques: [{ type: 'UniqueAccessories', overview: uniques }],
      minExalted: 5
    })
    console.log(
      'LOOT',
      rows.length,
      rows
        .slice(0, 6)
        .map((x) => `${x.name}=${x.valueExalted?.toFixed(0)}ex`)
        .join(', ')
    )
    console.log(filterSnippet(rows, 5, league).split('\n').slice(0, 6).join('\n'))
    expect(rows.length).toBeGreaterThan(0)

    const query = buildNameQuery({ type: 'Gold Ring' }, 'available')
    const search = await trade.search(league, query as unknown as TradeQuery)
    const listings = await trade.fetchListings(search.result.slice(0, 10), search.id)
    const summary = summarizeListings(listings, rates, 10)
    const check = evaluateWish(
      { id: 1, label: 'Gold Ring', query, maxPrice: { amount: 1, currency: 'exalted' }, createdAt: 0 },
      rates,
      { league, total: search.total, listings: summary.shown, checkedAt: Date.now() }
    )
    console.log(
      'WISH',
      search.total,
      'anúncios; até 1 ex:',
      check.hits.length,
      'mais barato',
      check.cheapest?.amount,
      check.cheapest?.currency
    )
    expect(search.total).toBeGreaterThan(0)
  })
})
