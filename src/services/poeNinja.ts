/**
 * Cliente dos endpoints de economia do poe.ninja para PoE2.
 * Documentação: https://poe.ninja/docs/api
 *
 * Observações da documentação (conferidas em 20/12/2026):
 *  - Só os endpoints de economia são públicos. Builds/perfis/personagens NÃO
 *    podem ser usados por apps de terceiros.
 *  - Os dados do PoE2 atualizam mais ou menos de hora em hora: não adianta
 *    buscar com mais frequência. Por isso o TTL mínimo aqui é 15 minutos.
 *  - Mandar User-Agent com contato e respeitar ETag.
 */
import type { Cache, CachedResult } from './cache'
import type { HttpClient } from './http'

export const NINJA_BASE = 'https://poe.ninja/poe2/api/economy'

/** Categorias aceitas pelo exchange overview do PoE2. */
export const EXCHANGE_TYPES = [
  'Currency',
  'Fragments',
  'Abyss',
  'UncutGems',
  'LineageSupportGems',
  'Essences',
  'SoulCores',
  'Idols',
  'Runes',
  'Ritual',
  'Expedition',
  'Delirium',
  'Breach',
  'Verisium',
  'Forgemarks'
] as const
export type ExchangeType = (typeof EXCHANGE_TYPES)[number]

/** Categorias aceitas pelo item overview (únicos) do PoE2. */
export const ITEM_TYPES = [
  'UniqueWeapons',
  'UniqueArmours',
  'UniqueAccessories',
  'UniqueFlasks',
  'UniqueCharms',
  'UniqueJewels',
  'UniqueSanctumRelics',
  'UniqueTablets',
  'PrecursorTablets'
] as const
export type ItemOverviewType = (typeof ITEM_TYPES)[number]

export interface NinjaLeague {
  id: string
  name: string
}

export interface NinjaSparkline {
  totalChange: number
  data: Array<number | null>
}

export interface NinjaCurrencyItem {
  id: string
  name: string
  image?: string
  category?: string
  detailsId?: string
}

export interface NinjaCore {
  items: NinjaCurrencyItem[]
  /** Quantas unidades de cada currency valem 1 da moeda primária (ex.: exalted: 331 por divine). */
  rates: Record<string, number>
  primary: string
  secondary: string
}

export interface ExchangeLine {
  id: string
  /** Preço em unidades da moeda primária (hoje, Divine). */
  primaryValue: number
  volumePrimaryValue?: number
  maxVolumeCurrency?: string
  maxVolumeRate?: number
  sparkline?: NinjaSparkline
}

export interface ExchangeOverview {
  core: NinjaCore
  lines: ExchangeLine[]
  items: NinjaCurrencyItem[]
}

export interface NinjaModifier {
  text: string
  optional?: boolean
  statIds?: string[]
}

export interface ItemOverviewLine {
  id: number
  itemId?: string
  detailsId?: string
  name: string
  baseType: string
  variant?: string
  category?: string
  primaryValue: number
  listingCount?: number
  corrupted?: boolean
  levelRequired?: number
  icon?: string
  sparkLine?: NinjaSparkline
  implicitModifiers?: NinjaModifier[]
  explicitModifiers?: NinjaModifier[]
  flavourText?: string
}

export interface ItemOverview {
  core: NinjaCore
  lines: ItemOverviewLine[]
}

export const MIN_NINJA_TTL_MS = 15 * 60_000

export class PoeNinjaClient {
  private readonly ttlMs: () => number

  constructor(
    private readonly http: HttpClient,
    private readonly cache: Cache,
    ttlMs: () => number
  ) {
    // Regra 3: nunca menos de 15 minutos, mesmo que a configuração peça menos.
    this.ttlMs = () => Math.max(MIN_NINJA_TTL_MS, ttlMs())
  }

  getLeagues(): Promise<CachedResult<NinjaLeague[]>> {
    return this.cachedGet<NinjaLeague[]>('ninja:leagues', `${NINJA_BASE}/leagues`, 60 * 60_000)
  }

  getExchange(league: string, type: ExchangeType): Promise<CachedResult<ExchangeOverview>> {
    const url = `${NINJA_BASE}/exchange/current/overview?league=${encodeURIComponent(league)}&type=${type}`
    return this.cachedGet<ExchangeOverview>(`ninja:exchange:${league}:${type}`, url, this.ttlMs())
  }

  getItems(league: string, type: ItemOverviewType): Promise<CachedResult<ItemOverview>> {
    const url = `${NINJA_BASE}/stash/current/item/overview?league=${encodeURIComponent(league)}&type=${type}`
    return this.cachedGet<ItemOverview>(`ninja:items:${league}:${type}`, url, this.ttlMs())
  }

  private cachedGet<T>(key: string, url: string, ttlMs: number): Promise<CachedResult<T>> {
    return this.cache.getOrFetch<T>(key, ttlMs, async (etag) => {
      const res = await this.http.request<T>(url, { etag })
      if (res.status === 304) return { kind: 'not-modified' }
      return { kind: 'fresh', value: res.data as T, etag: res.etag }
    })
  }
}
