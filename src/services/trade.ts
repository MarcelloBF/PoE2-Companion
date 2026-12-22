/**
 * Cliente da API de trade do PoE2 (pathofexile.com/trade2).
 *
 * Fluxo de uma busca:
 *  1. POST /api/trade2/search/poe2/{liga}  -> { id, total, result: [ids de anúncios] }
 *  2. GET  /api/trade2/fetch/{até 10 ids}?query={id} -> detalhes e preço dos anúncios
 *
 * Toda chamada passa pelo RateLimiter (regra 2). As listas fixas (stats, bases,
 * currencies) mudam pouco, então ficam 24 h em cache.
 */
import type { Cache, CachedResult } from './cache'
import type { HttpClient } from './http'
import type { RateLimiter } from './rateLimiter'

export const TRADE_API = 'https://www.pathofexile.com/api/trade2'
export const TRADE_SITE = 'https://www.pathofexile.com/trade2'
const LIST_TTL_MS = 24 * 60 * 60_000

export interface TradeStatEntry {
  id: string
  text: string
  type: string
  option?: { options: Array<{ id: number | string; text: string }> }
}

export interface TradeStatGroup {
  id: string
  label: string
  entries: TradeStatEntry[]
}

export interface TradeItemsGroup {
  id: string
  label: string
  entries: Array<{ type: string; name?: string; text?: string; flags?: { unique?: boolean } }>
}

export interface TradeStaticGroup {
  id: string
  label?: string
  entries: Array<{ id: string; text: string; image?: string }>
}

export interface TradeLeague {
  id: string
  realm: string
  text: string
}

/** Corpo da busca. Mantemos o tipo aberto porque a API aceita muitos filtros. */
export interface TradeQuery {
  query: {
    status: { option: string }
    type?: string
    name?: string
    stats?: Array<{
      type: 'and' | 'count' | 'weight' | 'not'
      filters: TradeStatFilter[]
      value?: { min?: number }
    }>
    filters?: Record<string, { filters: Record<string, unknown>; disabled?: boolean }>
  }
  sort: { price: 'asc' | 'desc' }
}

export interface TradeStatFilter {
  id: string
  value?: { min?: number; max?: number; weight?: number }
  disabled?: boolean
}

export interface TradeSearchResult {
  id: string
  total: number
  result: string[]
}

export interface TradeListing {
  id: string
  listing: {
    indexed: string
    price?: { type: string; amount: number; currency: string }
    account: { name: string; online?: unknown; lastCharacterName?: string }
    whisper?: string
  }
  item: {
    name: string
    typeLine: string
    baseType: string
    ilvl?: number
    rarity?: string
    corrupted?: boolean
    implicitMods?: Array<string | { description: string }>
    explicitMods?: Array<string | { description: string }>
    runeMods?: Array<string | { description: string }>
    enchantMods?: Array<string | { description: string }>
    craftedMods?: Array<string | { description: string }>
    fracturedMods?: Array<string | { description: string }>
    desecratedMods?: Array<string | { description: string }>
    requirements?: Array<{ name: string; values: Array<Array<string | number>> }>
    properties?: Array<{ name: string; values: Array<Array<string | number>> }>
    quality?: number
  }
}

export interface LimitOpts {
  maxWaitMs?: number
}

export class TradeClient {
  constructor(
    private readonly http: HttpClient,
    private readonly cache: Cache,
    private readonly limiter: RateLimiter
  ) {}

  getLeagues(): Promise<CachedResult<TradeLeague[]>> {
    return this.cachedList<TradeLeague[]>('leagues')
  }

  getStats(): Promise<CachedResult<TradeStatGroup[]>> {
    return this.cachedList<TradeStatGroup[]>('stats')
  }

  getItems(): Promise<CachedResult<TradeItemsGroup[]>> {
    return this.cachedList<TradeItemsGroup[]>('items')
  }

  getStatic(): Promise<CachedResult<TradeStaticGroup[]>> {
    return this.cachedList<TradeStaticGroup[]>('static')
  }

  /** `maxWaitMs`: se o limite pedir uma espera maior, lança RateLimitedError em vez de esperar. */
  async search(league: string, query: TradeQuery, opts: LimitOpts = {}): Promise<TradeSearchResult> {
    return this.limited<TradeSearchResult>(
      'trade-search',
      `${TRADE_API}/search/poe2/${encodeURIComponent(league)}`,
      {
        method: 'POST',
        body: query
      },
      opts
    )
  }

  /** Busca os detalhes de até 10 anúncios (limite da API). */
  async fetchListings(ids: string[], queryId: string, opts: LimitOpts = {}): Promise<TradeListing[]> {
    if (ids.length === 0) return []
    const url = `${TRADE_API}/fetch/${ids.slice(0, 10).join(',')}?query=${encodeURIComponent(queryId)}`
    const res = await this.limited<{ result: Array<TradeListing | null> }>('trade-fetch', url, {}, opts)
    return res.result.filter((r): r is TradeListing => r !== null)
  }

  /** URL do site de trade com a busca já pronta (botão "abrir no site"). */
  static searchUrl(league: string, queryId: string): string {
    return `${TRADE_SITE}/search/poe2/${encodeURIComponent(league)}/${queryId}`
  }

  private async limited<T>(
    policy: string,
    url: string,
    init: { method?: 'GET' | 'POST'; body?: unknown },
    opts: LimitOpts = {}
  ): Promise<T> {
    await this.limiter.acquire(policy, opts)
    try {
      const res = await this.http.request<T>(url, init)
      this.limiter.update(policy, res.headers, res.status)
      return res.data as T
    } catch (err) {
      // Em 429 o RateLimiter precisa saber, mesmo com erro.
      const status = (err as { status?: number }).status
      if (status === 429) this.limiter.update(policy, { get: () => null }, 429)
      throw err
    }
  }

  private cachedList<T>(name: string): Promise<CachedResult<T>> {
    return this.cache.getOrFetch<T>(`trade:data:${name}`, LIST_TTL_MS, async (etag) => {
      const res = await this.http.request<{ result: T }>(`${TRADE_API}/data/${name}`, { etag })
      if (res.status === 304) return { kind: 'not-modified' }
      return { kind: 'fresh', value: (res.data as { result: T }).result, etag: res.etag }
    })
  }
}
