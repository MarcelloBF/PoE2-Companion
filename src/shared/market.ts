/** Mercado agora: cotações das currencies principais e itens mais negociados (poe.ninja). */

export interface MarketRate {
  id: string
  name: string
  image?: string
  /** Quanto vale 1 unidade, em Exalted. */
  exalted: number
  /** Quanto vale 1 unidade, em Divine. */
  divine: number
  /** Quantas unidades compram 1 Divine. */
  perDivine: number
  /** Variação do preço em 7 dias, em % (do poe.ninja). */
  change7d?: number
}

export interface TradedItem {
  id: string
  name: string
  image?: string
  category: string
  categoryLabel: string
  divine: number
  exalted: number
  /** Volume negociado (valor em Divine) informado pelo poe.ninja. */
  volumeDivine: number
  change7d?: number
}

export interface MarketSnapshot {
  league: string
  fetchedAt: number
  stale: boolean
  exaltedPerDivine: number
  rates: MarketRate[]
  traded: TradedItem[]
  errors: string[]
}
