/**
 * Fase 6 (extras): conversor de currency, histórico de preços, "vale pegar do chão",
 * wishlist (busca refeita só quando o usuário pede) e exportação para CSV.
 *
 * Nada aqui roda sozinho em loop: cada busca no trade parte de um clique e passa pelo
 * RateLimiter. A compra é sempre feita pelo usuário no jogo.
 */
import { writeFileSync } from 'node:fs'
import { dialog, type BrowserWindow } from 'electron'
import { convert, currencyOptions } from '../extras/converter'
import { summarizeHistory } from '../extras/history'
import { buildLootList, filterSnippet } from '../extras/loot'
import { buildMarketRates, mostTraded } from '../extras/market'
import { buildNameQuery, evaluateWish } from '../extras/wishlist'
import { craftJournalCsv, farmSessionsCsv } from '../extras/csv'
import { buildRates, type CurrencyRates } from '../services/currencyRates'
import { EXCHANGE_TYPES, ITEM_TYPES, type ExchangeOverview, type ItemOverview } from '../services/poeNinja'
import { summarizeListings } from '../services/priceCheck'
import { TradeClient, type TradeQuery } from '../services/trade'
import type { ParsedItem } from '../parser/types'
import type { MarketSnapshot } from '../shared/market'
import type { PriceResult } from '../shared/price'
import type {
  ConversionResult,
  ConverterData,
  HistoryItem,
  HistoryRow,
  LootList,
  NewWishInput,
  WishlistCheck,
  WishlistEntry
} from '../shared/extras'
import type { CraftingService } from './craftingService'
import type { FarmService } from './farmService'
import type { AppServices } from './services'
import type { SettingsStore } from './settingsStore'

interface WishRow {
  id: number
  label: string
  query_json: string
  max_amount: number
  max_currency: string
  created_at: number
  last_check_json: string | null
}

export class ExtrasService {
  constructor(
    private readonly services: AppServices,
    private readonly settings: SettingsStore,
    private readonly farm: FarmService,
    private readonly crafting: () => CraftingService | undefined,
    private readonly window: () => BrowserWindow | undefined
  ) {}

  // ---------- Conversor ----------

  private async rates(league: string): Promise<{ rates: CurrencyRates; fetchedAt: number; stale: boolean }> {
    const res = await this.services.ninja.getExchange(league, 'Currency')
    return { rates: buildRates(res.value), fetchedAt: res.fetchedAt, stale: res.stale }
  }

  async converter(): Promise<ConverterData> {
    const league = await this.services.resolveLeague()
    const { rates, fetchedAt, stale } = await this.rates(league)
    return { league, fetchedAt, stale, currencies: currencyOptions(rates) }
  }

  async convert(amount: number, from: string, to: string): Promise<ConversionResult | { error: string }> {
    const data = await this.converter()
    return convert(data.currencies, amount, from, to) ?? { error: 'Currency sem cotação no poe.ninja.' }
  }

  // ---------- Histórico ----------

  history(): HistoryItem[] {
    const rows = this.services.db
      .prepare(
        `SELECT checked_at, league, item_name, base_type, rarity, source, value_divine, value_exalted, details_json
         FROM price_history ORDER BY checked_at DESC LIMIT 5000`
      )
      .all() as unknown as Array<{
      checked_at: number
      league: string
      item_name: string
      base_type: string
      rarity: string
      source: string
      value_divine: number | null
      value_exalted: number | null
      details_json: string | null
    }>
    const parsed: HistoryRow[] = rows.map((r) => {
      let tradeUrl: string | undefined
      try {
        tradeUrl = (JSON.parse(r.details_json ?? '{}') as { tradeUrl?: string }).tradeUrl
      } catch {
        tradeUrl = undefined
      }
      return {
        checkedAt: r.checked_at,
        league: r.league,
        itemName: r.item_name,
        baseType: r.base_type,
        rarity: r.rarity,
        source: r.source,
        valueDivine: r.value_divine ?? undefined,
        valueExalted: r.value_exalted ?? undefined,
        tradeUrl
      }
    })
    return summarizeHistory(parsed)
  }

  deleteHistory(item: { league: string; itemName: string; baseType: string; rarity: string }): void {
    this.services.db
      .prepare(
        'DELETE FROM price_history WHERE league = ? AND item_name = ? AND base_type = ? AND rarity = ?'
      )
      .run(item.league, item.itemName, item.baseType, item.rarity)
  }

  // ---------- Vale pegar do chão ----------

  async loot(minExalted: number): Promise<LootList> {
    const league = await this.services.resolveLeague()
    const errors: string[] = []
    let stale = false
    let fetchedAt = Date.now()
    const exchanges: Array<{ type: string; overview: ExchangeOverview }> = []
    for (const type of EXCHANGE_TYPES) {
      try {
        const res = await this.services.ninja.getExchange(league, type)
        stale ||= res.stale
        fetchedAt = Math.min(fetchedAt, res.fetchedAt)
        exchanges.push({ type, overview: res.value })
      } catch (err) {
        errors.push(`${type}: ${(err as Error).message}`)
      }
    }
    const uniques: Array<{ type: string; overview: ItemOverview }> = []
    for (const type of ITEM_TYPES) {
      try {
        const res = await this.services.ninja.getItems(league, type)
        stale ||= res.stale
        fetchedAt = Math.min(fetchedAt, res.fetchedAt)
        uniques.push({ type, overview: res.value })
      } catch (err) {
        errors.push(`${type}: ${(err as Error).message}`)
      }
    }
    const rows = buildLootList({ exchanges, uniques, minExalted })
    return {
      league,
      fetchedAt,
      stale,
      minExalted,
      exaltedPerDivine: exchanges.find((e) => e.type === 'Currency')?.overview.core?.rates?.['exalted'],
      rows,
      filterSnippet: filterSnippet(rows, minExalted, league),
      errors
    }
  }

  // ---------- Mercado agora ----------

  /** Cotações e mais negociados. Usa o cache do poe.ninja (nada de polling). */
  async market(limit = 40): Promise<MarketSnapshot> {
    const league = await this.services.resolveLeague()
    const errors: string[] = []
    let stale = false
    let fetchedAt = Date.now()
    const exchanges: Array<{ type: string; overview: ExchangeOverview }> = []
    for (const type of EXCHANGE_TYPES) {
      try {
        const res = await this.services.ninja.getExchange(league, type)
        stale ||= res.stale
        fetchedAt = Math.min(fetchedAt, res.fetchedAt)
        exchanges.push({ type, overview: res.value })
      } catch (err) {
        errors.push(`${type}: ${(err as Error).message}`)
      }
    }
    const currency = exchanges.find((e) => e.type === 'Currency')?.overview
    if (!currency) throw new Error('O poe.ninja não respondeu as cotações de currency.')
    return {
      league,
      fetchedAt,
      stale,
      exaltedPerDivine: buildRates(currency).exaltedPerDivine,
      rates: buildMarketRates(currency),
      traded: mostTraded(exchanges, limit),
      errors
    }
  }

  // ---------- Wishlist ----------

  private toEntry(r: WishRow): WishlistEntry {
    return {
      id: r.id,
      label: r.label,
      query: JSON.parse(r.query_json) as Record<string, unknown>,
      maxPrice: { amount: r.max_amount, currency: r.max_currency as WishlistEntry['maxPrice']['currency'] },
      createdAt: r.created_at,
      lastCheck: r.last_check_json ? (JSON.parse(r.last_check_json) as WishlistCheck) : undefined
    }
  }

  wishlist(): WishlistEntry[] {
    const rows = this.services.db
      .prepare('SELECT * FROM wishlist ORDER BY created_at DESC')
      .all() as unknown as WishRow[]
    return rows.map((r) => this.toEntry(r))
  }

  addWish(input: NewWishInput): WishlistEntry[] {
    const query = input.query ?? buildNameQuery(input, this.settings.get().tradeStatus)
    const q = (query as { query?: Record<string, unknown> }).query
    if (!q || (!q['name'] && !q['type'] && !q['stats'] && !q['filters']))
      throw new Error('Informe o nome do item ou a base.')
    if (!(input.maxPrice.amount > 0)) throw new Error('Informe um preço máximo maior que zero.')
    this.services.db
      .prepare(
        'INSERT INTO wishlist (label, query_json, max_amount, max_currency, created_at) VALUES (?, ?, ?, ?, ?)'
      )
      .run(
        input.label.trim() || String(q['name'] ?? q['type']),
        JSON.stringify(query),
        input.maxPrice.amount,
        input.maxPrice.currency,
        Date.now()
      )
    return this.wishlist()
  }

  /** Cria um desejo a partir do último price check (usa a mesma busca do trade). */
  addWishFromItem(
    item: ParsedItem,
    price: PriceResult | undefined,
    maxPrice: NewWishInput['maxPrice']
  ): WishlistEntry[] {
    const label = item.name ? `${item.name} (${item.baseType})` : item.typeLine
    const query =
      price?.tradeQuery ??
      buildNameQuery(
        { name: item.rarity === 'Unique' ? item.name : undefined, type: item.baseType },
        this.settings.get().tradeStatus
      )
    return this.addWish({ label, query, maxPrice })
  }

  removeWish(id: number): WishlistEntry[] {
    this.services.db.prepare('DELETE FROM wishlist WHERE id = ?').run(id)
    return this.wishlist()
  }

  /** Refaz UMA busca salva (1 search + 1 fetch, pelo RateLimiter). */
  async checkWish(id: number): Promise<WishlistEntry[]> {
    const row = this.services.db.prepare('SELECT * FROM wishlist WHERE id = ?').get(id) as unknown as
      WishRow | undefined
    if (!row) throw new Error('Item da wishlist não encontrado.')
    const entry = this.toEntry(row)
    const league = await this.services.resolveLeague()
    const { rates } = await this.rates(league)
    const search = await this.services.trade.search(league, entry.query as unknown as TradeQuery)
    const listings = await this.services.trade.fetchListings(search.result.slice(0, 10), search.id)
    const summary = summarizeListings(listings, rates, 10)
    const all = [
      ...summary.shown,
      ...listings
        .filter((l) => l.listing.price && summary.unknownCurrencies.includes(l.listing.price.currency))
        .map((l) => ({
          amount: l.listing.price!.amount,
          currency: l.listing.price!.currency,
          currencyName: l.listing.price!.currency,
          indexed: l.listing.indexed,
          whisper: l.listing.whisper
        }))
    ]
    const check = evaluateWish(entry, rates, {
      league,
      total: search.total,
      listings: all,
      checkedAt: Date.now(),
      tradeUrl: TradeClient.searchUrl(league, search.id)
    })
    this.services.db
      .prepare('UPDATE wishlist SET last_check_json = ? WHERE id = ?')
      .run(JSON.stringify(check), id)
    return this.wishlist()
  }

  /** "Verificar todos": no máximo N buscas por pedido (regra 2), as mais antigas primeiro. */
  async checkAll(onProgress: (msg: string) => void): Promise<{ entries: WishlistEntry[]; skipped: number }> {
    const max = this.settings.get().upgradeMaxSearches
    const order = this.wishlist().sort(
      (a, b) => (a.lastCheck?.checkedAt ?? 0) - (b.lastCheck?.checkedAt ?? 0)
    )
    const todo = order.slice(0, max)
    for (const [i, e] of todo.entries()) {
      onProgress(`Buscando ${i + 1}/${todo.length}: ${e.label}`)
      await this.checkWish(e.id)
    }
    return { entries: this.wishlist(), skipped: order.length - todo.length }
  }

  // ---------- CSV ----------

  async exportCsv(which: 'farm' | 'craft'): Promise<{ path?: string; count: number }> {
    let csv: string
    let count: number
    if (which === 'farm') {
      const sessions = this.farm.allSessions()
      csv = farmSessionsCsv(sessions)
      count = sessions.length
    } else {
      const crafting = this.crafting()
      if (!crafting) throw new Error('O crafting não está carregado.')
      const entries = crafting.journalList().entries
      csv = craftJournalCsv(entries)
      count = entries.length
    }
    const date = new Date().toISOString().slice(0, 10)
    const win = this.window()
    const opts = {
      title: 'Exportar CSV',
      defaultPath: `${which === 'farm' ? 'sessoes-farm' : 'diario-craft'}-${date}.csv`,
      filters: [{ name: 'CSV', extensions: ['csv'] }]
    }
    const res = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts)
    if (res.canceled || !res.filePath) return { count }
    writeFileSync(res.filePath, csv, 'utf8')
    return { path: res.filePath, count }
  }
}
