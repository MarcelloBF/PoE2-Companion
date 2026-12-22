/**
 * Resultado de um price check, no formato que a interface recebe.
 * Fica em shared/ porque o processo principal produz e a interface exibe.
 */

export type PriceSource = 'ninja-exchange' | 'ninja-unique' | 'trade' | 'none'

export interface PricedListing {
  amount: number
  currency: string
  /** Nome legível da currency ("Exalted Orb"). */
  currencyName: string
  divine?: number
  exalted?: number
  indexed: string
  /** Mensagem pronta para colar no chat do jogo. O app NUNCA envia sozinho. */
  whisper?: string
}

export interface PriceFilterSummary {
  label: string
  min?: number
}

/** Nível da busca de raros no trade: 0 = mais exata, 1 = meio-termo (padrão), 2 = mais aberta. */
export type SearchLevel = 0 | 1 | 2
export const DEFAULT_SEARCH_LEVEL: SearchLevel = 1

/** Filtro que o usuário pode marcar, desmarcar e ajustar no resultado. */
export interface EditableFilter {
  id: string
  group: 'mod' | 'item'
  label: string
  /** Valor do seu item. Ausente = filtro só de marcar/desmarcar. */
  value?: number
  min?: number
  enabled: boolean
}

/** O que o usuário escolheu para um filtro. */
export type FilterChoice = Pick<EditableFilter, 'id' | 'enabled' | 'min'>

export interface PriceResult {
  source: PriceSource
  league: string
  /** Buscas do trade usadas na janela mais apertada (ex.: 12 de 29 em 5 min). */
  tradeQuota?: { used: number; max: number; periodSec: number; freeInSec: number }
  /** Resultado reaproveitado de uma consulta recente ao mesmo item (não gastou busca). */
  cachedAgoSec?: number
  /** Só em buscas com níveis (raros e mágicos com mods): qual nível foi usado. */
  searchLevel?: SearchLevel
  /** Filtros editáveis (só em buscas no trade). */
  editable?: EditableFilter[]
  /** true = busca com os filtros escolhidos pelo usuário. */
  custom?: boolean
  /** Valor de 1 unidade. */
  unitDivine?: number
  unitExalted?: number
  /** Valor da pilha inteira (currency). */
  stackSize?: number
  totalDivine?: number
  totalExalted?: number
  /** Só no trade: anúncios mais baratos, mediana e total encontrado. */
  listings?: PricedListing[]
  medianDivine?: number
  medianExalted?: number
  totalListings?: number
  tradeUrl?: string
  filters?: PriceFilterSummary[]
  ignoredMods?: string[]
  queryDescription?: string
  /** Busca usada no trade (para salvar na wishlist). */
  tradeQuery?: Record<string, unknown>
  /** Variação de 7 dias (%) do poe.ninja. */
  change7d?: number
  /** Quantos anúncios embasam o preço do poe.ninja. */
  listingCount?: number
  /** Avisos para o usuário (cache antigo, poucos anúncios, etc.). */
  notes: string[]
  /** Quando os dados de preço foram obtidos (ms). */
  pricedAt: number
}
