/**
 * Tipos da Fase 3 (agente de upgrade) que a interface recebe.
 */
import type { NumberSource } from './build'
import type { PricedListing } from './price'

/** O que o usuário precisa melhorar. */
export type NeedKind =
  | 'fire-res'
  | 'cold-res'
  | 'lightning-res'
  | 'chaos-res'
  | 'all-res'
  | 'life'
  | 'energy-shield'
  | 'armour'
  | 'evasion'
  | 'str'
  | 'dex'
  | 'int'
  | 'move-speed'
  | 'skill-level'
  | 'damage'

/** Tipo de "+X ao nível das skills" procurado. */
export type SkillLevelType = 'all' | 'spell' | 'attack' | 'melee' | 'projectile' | 'minion'

export interface UpgradeNeed {
  kind: NeedKind
  /** Quanto falta (ex.: 23 de resistência). "Mais dano" não usa. */
  amount?: number
  skillType?: SkillLevelType
}

export interface UpgradeBudget {
  amount: number
  currency: 'exalted' | 'divine'
}

export interface UpgradeRequest {
  need: UpgradeNeed
  budget?: UpgradeBudget
  /** Força um slot. Sem isso, o agente usa o de menor custo de troca. */
  slot?: string
}

/** Necessidade detectada no painel de status ("Resistência a fogo: 52% / faltam 23%"). */
export interface DetectedNeed {
  need: UpgradeNeed
  title: string
  detail: string
}

/** Opção da lista de necessidades na tela. */
export interface NeedOption {
  kind: NeedKind
  label: string
  /** Pede um valor ("quanto precisa")? */
  needsAmount: boolean
  unit?: '%'
}

/** Um mod do item atual que a busca tenta manter. */
export interface KeptMod {
  template: string
  /** Texto em português. */
  label: string
  value: number
  /** Mínimo usado no filtro. */
  min: number
  weight: number
  /** Por que é importante, quando não vem só do perfil ("sua resistência a frio cairia abaixo do cap"). */
  reason?: string
}

/** Um slot avaliado: o que eu perderia ao trocar o item atual. */
export interface SlotCandidate {
  slot: string
  itemName?: string
  unique: boolean
  /** Quanto custa trocar (soma dos pesos do que se perde). Menor = melhor. */
  cost: number
  /** Explicação em português ("trocar o Anel 2 perde só +40 de mana máxima"). */
  reasoning: string
  keep: KeptMod[]
  /** Mods que podem ser perdidos (texto em português). */
  dropped: string[]
  /** Quanto o item atual já dá para a necessidade (o novo precisa repor isso). */
  needOnItem: number
}

export interface UpgradeFilterInfo {
  kind: 'gain' | 'keep' | 'requirement' | 'type' | 'budget'
  label: string
}

/** Uma busca feita no trade (a original ou uma relaxada). */
export interface UpgradeAttempt {
  slot: string
  /** O que foi relaxado em relação à busca original. */
  relaxed: string[]
  filters: UpgradeFilterInfo[]
  total: number
  tradeUrl?: string
}

export interface StatChange {
  key: string
  label: string
  unit?: '%'
  before?: number
  after?: number
}

export interface UpgradeCandidate {
  name: string
  baseType: string
  rarity?: string
  price: PricedListing
  /** Mods do item novo, em português. */
  mods: string[]
  /** O que eu ganho e o que eu perco em relação ao item atual (em português). */
  gained: string[]
  lost: string[]
  /** Como fica o painel de status com o item. */
  stats: StatChange[]
  statsSource: NumberSource
  /** Texto do item no formato do PoB (para o "testar no PoB"). */
  pobText: string
  pobError?: string
}

export interface UpgradeResult {
  request: UpgradeRequest
  needLabel: string
  slots: SlotCandidate[]
  /** Slot usado na busca que deu resultado (ou o último tentado). */
  slot?: SlotCandidate
  attempts: UpgradeAttempt[]
  searchesUsed: number
  maxSearches: number
  candidates: UpgradeCandidate[]
  tradeUrl?: string
  notes: string[]
  createdAt: number
  error?: string
}

export interface UpgradeHistoryEntry {
  id: number
  createdAt: number
  title: string
  slot?: string
  found: number
  cheapestExalted?: number
}

/** O que a tela do agente precisa para montar o formulário. */
export interface UpgradeOverview {
  characterName?: string
  /** Erro que impede o agente (ex.: nenhum personagem importado). */
  blocker?: string
  hasProfile: boolean
  pobAvailable: boolean
  maxSearches: number
  needOptions: NeedOption[]
  skillTypes: Array<{ id: SkillLevelType; label: string }>
  detected: DetectedNeed[]
}
