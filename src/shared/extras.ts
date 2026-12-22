/** Tipos da Fase 6 (extras) compartilhados entre o processo principal e a tela. */

export interface CurrencyOption {
  id: string
  name: string
  /** Quanto 1 unidade vale em Divine (poe.ninja). */
  divine: number
}

export interface ConversionResult {
  amount: number
  from: CurrencyOption
  to: CurrencyOption
  result: number
  /** "1 Divine Orb = 331 Exalted Orb" */
  rateText: string
}

export interface ConverterData {
  league: string
  fetchedAt: number
  stale: boolean
  currencies: CurrencyOption[]
}

export interface HistoryRow {
  checkedAt: number
  league: string
  itemName: string
  baseType: string
  rarity: string
  source: string
  valueDivine?: number
  valueExalted?: number
  tradeUrl?: string
}

export interface HistoryItem {
  key: string
  itemName: string
  baseType: string
  rarity: string
  league: string
  checks: number
  firstAt: number
  lastAt: number
  lastDivine?: number
  lastExalted?: number
  minDivine?: number
  maxDivine?: number
  /** Variação entre a primeira e a última consulta com preço (%). */
  changePercent?: number
  lastTradeUrl?: string
  points: Array<{ at: number; divine?: number; exalted?: number; source: string }>
}

export interface LootRow {
  name: string
  /** Base do item (para filtro de loot). Em currency é o próprio nome. */
  baseType: string
  category: string
  kind: 'stackable' | 'unique'
  valueDivine: number
  valueExalted?: number
  listings?: number
  volumeDivine?: number
}

export interface LootList {
  league: string
  fetchedAt: number
  stale: boolean
  minExalted: number
  exaltedPerDivine?: number
  rows: LootRow[]
  /** Trecho pronto para colar num filtro de loot (o app não altera seu filtro). */
  filterSnippet: string
  errors: string[]
}

export type WishCurrency = 'exalted' | 'divine' | 'chaos'

export interface WishlistEntry {
  id: number
  label: string
  /** Busca do trade (formato da API). */
  query: Record<string, unknown>
  maxPrice: { amount: number; currency: WishCurrency }
  createdAt: number
  lastCheck?: WishlistCheck
}

export interface WishlistListing {
  amount: number
  currency: string
  currencyName: string
  divine?: number
  exalted?: number
  indexed: string
  whisper?: string
}

export interface WishlistCheck {
  checkedAt: number
  league: string
  total: number
  maxDivine?: number
  /** Anúncios até o preço máximo (mais baratos primeiro). */
  hits: WishlistListing[]
  cheapest?: WishlistListing
  tradeUrl?: string
  notes: string[]
}

export interface NewWishInput {
  label: string
  /** Nome do único ou base (busca simples) quando não há query pronta. */
  name?: string
  type?: string
  query?: Record<string, unknown>
  maxPrice: { amount: number; currency: WishCurrency }
}
