/**
 * Teste de ponta a ponta contra as APIs REAIS (poe.ninja e trade).
 * Não roda no `npm test` normal, para não gastar requisições à toa.
 *
 * Para rodar:   $env:LIVE=1; npx vitest run src/services/priceCheck.live.test.ts
 *
 * Faz poucas requisições: listas do trade (com cache de 24 h, mas aqui o banco
 * é em memória), 2 consultas ao poe.ninja e 1 busca + 1 fetch no trade.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseItem } from '../parser/itemParser'
import { Cache } from './cache'
import { openDatabase } from './db'
import { HttpClient } from './http'
import { PoeNinjaClient } from './poeNinja'
import { PriceChecker } from './priceCheck'
import { DEFAULT_QUERY_OPTIONS } from './rareQuery'
import { RateLimiter } from './rateLimiter'
import { TradeClient } from './trade'

const LIVE = process.env['LIVE'] === '1'
const fixture = (name: string) =>
  parseItem(readFileSync(join(__dirname, '..', 'parser', 'fixtures', name), 'utf8'))

describe.skipIf(!LIVE)('price check com APIs reais', () => {
  const cache = new Cache(openDatabase(':memory:'))
  const http = new HttpClient({
    appVersion: '0.1.0-test',
    getContact: () => process.env['POE_CONTACT'] ?? ''
  })
  const ninja = new PoeNinjaClient(http, cache, () => 20 * 60_000)
  const trade = new TradeClient(http, cache, new RateLimiter())
  let league = ''
  const checker = new PriceChecker({
    ninja,
    trade,
    getLeague: () => league,
    getQueryOptions: () => DEFAULT_QUERY_OPTIONS
  })

  it('lista as ligas e usa a primeira (liga atual)', async () => {
    const leagues = (await ninja.getLeagues()).value
    expect(leagues.length).toBeGreaterThan(0)
    league = leagues[0]!.id
    console.log('Liga:', league)
  })

  it('currency: Exalted Orb em pilha', async () => {
    const r = await checker.check(fixture('provisional-currency-exalted.txt'))
    console.log('Exalted x7:', r.totalExalted?.toFixed(2), 'ex /', r.totalDivine?.toFixed(4), 'div')
    expect(r.source).toBe('ninja-exchange')
  }, 30_000)

  it('único: Temporalis', async () => {
    const r = await checker.check(fixture('provisional-unique-temporalis.txt'))
    console.log('Temporalis:', r.unitDivine, 'div', r.notes)
    expect(r.source).toBe('ninja-unique')
  }, 30_000)

  it('raro: anel com vida e resistências', async () => {
    const r = await checker.check(fixture('provisional-rare-ring.txt'))
    console.log('Anel:', r.totalListings, 'anúncios; mediana', r.medianExalted?.toFixed(1), 'ex;', r.tradeUrl)
    console.log(
      'Filtros:',
      r.filters?.map((f) => f.label)
    )
    expect(r.source).toBe('trade')
    expect(r.tradeUrl).toBeDefined()
  }, 60_000)

  it('raro: armadura (1 busca, no nível do meio)', async () => {
    const r = await checker.check(fixture('provisional-rare-body-runes.txt'))
    console.log('Armadura:', r.totalListings, 'anúncios;', r.queryDescription)
    console.log('Notas:', r.notes)
    expect(r.source).toBe('trade')
    expect(r.totalListings).toBeGreaterThan(0)
  }, 120_000)
})
