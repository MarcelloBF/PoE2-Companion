/**
 * Tipos da Fase 4 (farm de Divines) que a interface recebe.
 */

// ---------- Mercado ----------

export interface MarketItem {
  id: string
  name: string
  /** Categoria do poe.ninja (Currency, Breach, UniqueArmours...). */
  category: string
  /** Mecânica, pelo mapeamento editável (mechanics.json). */
  mechanic?: string
  valueDivine: number
  valueExalted?: number
  /** Variação de 7 dias (%). */
  change7d?: number
  /** Volume negociado (em Divine), quando o poe.ninja informa. */
  volumeDivine?: number
  /** Anúncios no trade (só únicos). */
  listings?: number
}

export interface MarketCategory {
  type: string
  label: string
  top: MarketItem[]
}

export interface MechanicSummary {
  mechanic: string
  items: number
  /** Soma do valor dos itens mais caros da mecânica (Divine): indica o que está pagando bem. */
  topValueDivine: number
  /** Variação média de 7 dias, ponderada pelo volume quando houver. */
  avgChange7d?: number
  best: MarketItem[]
  /** Itens usados para rodar a mecânica (custo), pelo entryNames do mechanics.json. */
  entries: MarketItem[]
  /** Itens que valem dropar (a mecânica sem os de entrada), do mais caro ao mais barato. */
  drops: MarketItem[]
}

export interface MarketOverview {
  league: string
  fetchedAt: number
  /** Algum dado veio do cache antigo (sem conexão)? */
  stale: boolean
  exaltedPerDivine?: number
  categories: MarketCategory[]
  risers: MarketItem[]
  fallers: MarketItem[]
  mechanics: MechanicSummary[]
  opportunities: ExchangeOpportunity[]
  errors: string[]
}

/** Aviso de conversão fora da média (nunca executa nada). */
export interface ExchangeOpportunity {
  itemId: string
  name: string
  kind: 'below-average' | 'above-average' | 'pair-mismatch'
  /** Desvio em %. */
  deviation: number
  /** O cálculo, em português. */
  explanation: string
}

// ---------- Estratégias ----------

export interface StrategyCost {
  name: string
  quantity: number
  /** Preço manual (Exalted) para o que o poe.ninja não cobre (ex.: waystones). */
  manualPriceExalted?: number
}

export interface FarmStrategy {
  id: string
  name: string
  mechanic: string
  description: string
  /** Itens gastos por mapa. */
  costs: StrategyCost[]
  expectedDrops: string[]
  requirements: string
  notes: string
  /** Exemplo genérico ("exemplo — edite para a liga atual"). */
  example?: boolean
}

export interface PricedCost extends StrategyCost {
  unitDivine?: number
  totalDivine?: number
  source: 'ninja' | 'manual' | 'none'
}

export interface StrategyCard {
  strategy: FarmStrategy
  costs: PricedCost[]
  costPerMapDivine: number
  costPerMapExalted?: number
  /** Itens sem preço (não entram no custo). */
  unpriced: string[]
  /** Resultado real das sessões já feitas com esta estratégia. */
  history?: RankingRow
}

// ---------- Sessões ----------

export type FarmEntryKind = 'cost' | 'loot'
export type FarmEntrySource = 'ninja' | 'trade' | 'manual'

export interface FarmEntry {
  id: number
  sessionId: number
  at: number
  kind: FarmEntryKind
  name: string
  quantity: number
  /** Preço congelado no momento do registro. */
  unitDivine: number
  totalDivine: number
  source: FarmEntrySource
  /** Mapa extra (+1 mapa no contador)? */
  map?: boolean
}

export interface FarmSession {
  id: number
  strategyId: string
  strategyName: string
  mechanic: string
  character: string
  league: string
  startedAt: number
  endedAt?: number
  /** Tempo ativo acumulado até a última pausa (ms). */
  activeMs: number
  /** Desde quando está rodando (undefined = pausada ou finalizada). */
  runningSince?: number
  maps: number
  status: 'running' | 'paused' | 'finished'
  exaltedPerDivine?: number
}

export interface SessionSummary {
  session: FarmSession
  elapsedMs: number
  lootDivine: number
  costDivine: number
  netDivine: number
  divinePerHour?: number
  profitPerMap?: number
  topDrops: Array<{ name: string; quantity: number; totalDivine: number }>
  entries: FarmEntry[]
}

export interface NewEntryInput {
  kind: FarmEntryKind
  name: string
  quantity: number
  /** Preço unitário informado pelo usuário (manual). Sem isso, o app busca no poe.ninja. */
  unitPrice?: { amount: number; currency: 'exalted' | 'divine' }
  map?: boolean
}

// ---------- Ranking ----------

export type RankingGroup = 'strategy' | 'character' | 'league'

export interface RankingRow {
  key: string
  sessions: number
  hours: number
  netDivine: number
  /** Lucro líquido total / horas totais. */
  divinePerHour?: number
  /** Poucas sessões para confiar no número. */
  lowSample: boolean
}

export interface FarmOverview {
  strategies: StrategyCard[]
  active?: SessionSummary
  recent: SessionSummary[]
  ranking: Record<RankingGroup, RankingRow[]>
  characterName?: string
  league: string
  exaltedPerDivine?: number
  lootHotkey: string
  strategiesFile: string
  mechanicsFile: string
}
