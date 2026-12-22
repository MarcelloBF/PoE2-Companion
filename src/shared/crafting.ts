/**
 * Tipos do assistente de crafting (Fase 5).
 *
 * Regra 8: os pesos de mods do PoE2 não vêm dos arquivos do jogo. A poe2wiki só
 * diz SE um mod pode aparecer numa base (peso 0 ou 1). O "quanto" é estimativa:
 * por padrão, todo mod que pode aparecer tem o mesmo peso (DEFAULT_WEIGHT), e o
 * usuário corrige em mods-overrides.json. Toda porcentagem mostrada leva o rótulo
 * "estimativa", a fonte e a versão dos dados.
 */

export type Affix = 'prefix' | 'suffix'

export interface ModStat {
  id: string
  min: number
  max: number
}

/** Mod de item como veio da poe2wiki (tabelas mods, mod_stats e mod_spawn_weights). */
export interface CraftMod {
  id: string
  /** Nome do afixo no jogo ("of Magma"). */
  name: string
  affix: Affix
  /** Família do mod (mod_type da wiki, ex.: "FireResistance"). Tiers são contados dentro dela. */
  family: string
  /** Grupos: dois mods do mesmo grupo não convivem no item. */
  groups: string[]
  /** Nível mínimo do item (required_level da wiki). */
  level: number
  /** Texto com faixas, ex.: "+(36-40)% to Fire Resistance". */
  text: string
  tags: string[]
  stats: ModStat[]
  /** Regras de aparecimento por tag, na ordem da wiki: vale a primeira tag que a base tiver. */
  spawn: Array<{ tag: string; weight: number }>
}

export interface CraftBase {
  name: string
  /** Classe do item (class_id da wiki, ex.: "Ring", "Body Armour"). */
  itemClass: string
  tags: string[]
  dropLevel: number
}

export type EssenceMode = 'magicToRare' | 'rareReplace'

export interface EssenceOutcome {
  /** Texto da categoria como no jogo ("Armour, Belt or Jewellery"). */
  appliesTo: string
  /** Classes de item que a categoria cobre. */
  itemClasses: string[]
  /** Texto do mod garantido. */
  text: string
  /** Mod da wiki com o mesmo texto (para saber prefixo/sufixo e grupo), se achado. */
  modId?: string
}

export interface EssenceData {
  name: string
  /** lesser | normal | greater | perfect | special */
  grade: 'lesser' | 'normal' | 'greater' | 'perfect' | 'special'
  mode: EssenceMode
  outcomes: EssenceOutcome[]
}

export interface DataVersion {
  /** Versão do jogo mais recente na wiki no momento da importação (tabela versions). */
  patch: string
  patchDate: string
  importedAt: string
  source: string
}

export interface ModsFile {
  dataVersion: DataVersion
  mods: CraftMod[]
  bases: CraftBase[]
  essences: EssenceData[]
}

/** Sobrescritas do usuário (mods-overrides.json). Nunca apagadas ao reimportar. */
export interface ModOverrides {
  /** Peso estimado por id de mod (vale para todas as bases). */
  weights: Record<string, number>
  /** Notas sobre de onde veio cada peso. */
  notes?: Record<string, string>
}

/** Peso padrão de um mod que pode aparecer (estimativa: todos iguais). */
export const DEFAULT_WEIGHT = 1000

// ---------- Item sendo craftado ----------

export type CraftRarity = 'normal' | 'magic' | 'rare'

export interface ItemMod {
  modId: string
  /** Mods fraturados não saem com Chaos/Annulment. */
  fractured?: boolean
  /** Mod de desecration ainda não revelado. */
  desecrated?: boolean
}

export interface CraftItem {
  base: string
  itemLevel: number
  rarity: CraftRarity
  mods: ItemMod[]
}

/** Um mod desejado: família + tier mínimo (1 = melhor). */
export interface CraftTarget {
  family: string
  /** Tier mínimo aceito (1 = o melhor tier para essa base e item level). */
  maxTier: number
  required: boolean
}

// ---------- Regras de currency (currency-rules.json) ----------

export type CurrencyAction =
  | 'transmute' // normal -> mágico com 1 mod
  | 'augment' // mágico com 1 mod -> +1 mod
  | 'regal' // mágico -> raro, +1 mod
  | 'alchemy' // normal/mágico -> raro com 4 mods
  | 'exalt' // raro -> +1 mod
  | 'chaos' // raro: tira 1 e põe 1
  | 'annul' // mágico/raro: tira 1
  | 'essence' // depende da essência
  | 'desecrate' // raro: +1 mod oculto
  | 'fracture'
  | 'divine'
  | 'vaal'

export interface CurrencyRule {
  /** Nome no jogo (o mesmo do poe.ninja, para o preço). */
  name: string
  action: CurrencyAction
  /** Raridades em que pode ser usada. */
  rarities: CraftRarity[]
  /** Nível mínimo dos mods adicionados (Greater/Perfect). */
  minModLevel?: number
  /** Classes de item em que funciona (bones de desecration). Vazio = qualquer. */
  itemClasses?: string[]
  /** Só listar, nunca usar nos caminhos (ex.: Vaal). */
  listOnly?: boolean
  /** Explicação em português. */
  description: string
  /** Página da poe2wiki usada para confirmar. */
  source: string
}

export type OmenEffect =
  | 'onlyPrefix'
  | 'onlySuffix'
  | 'twoMods'
  | 'removeLowestLevel'
  | 'removeOnlyDesecrated'
  | 'catalyst'
  | 'other'

export interface OmenRule {
  name: string
  /** Ação de currency que o omen altera. */
  appliesTo: CurrencyAction | 'reveal'
  effect: OmenEffect
  /** Para onlyPrefix/onlySuffix: o lado que é afetado (ex.: tirar só prefixo). */
  description: string
  listOnly?: boolean
}

export interface CurrencyRulesFile {
  dataVersion: { patch: string; checkedAt: string; source: string }
  currencies: CurrencyRule[]
  omens: OmenRule[]
  /** Limites de mods por raridade. */
  limits: Record<'magic' | 'rare', { prefix: number; suffix: number }>
}

// ---------- Resultados (calculadora, caminhos, simulação) ----------

export interface StepOdds {
  currency: string
  omens: string[]
  applicable: boolean
  reason?: string
  /** Chance de ganhar pelo menos 1 objetivo que falta (no tier pedido). */
  pHit: number
  /** Chance de vir a família desejada em qualquer tier. */
  pFamily: number
  /** Dado que veio a família, chance de ser no tier pedido. */
  pTierGivenFamily: number
  /** Chance de perder um objetivo ou de não ter mais como completar sem remover mods. */
  pBrick: number
  /** Chance de a remoção tirar um mod que você queria (Chaos/Annulment/essência Perfect). */
  pLoseDesired: number
  expectedTries?: number
  /** Custo por tentativa (currency + omens), em Exalted. */
  costPerTryExalted?: number
  expectedCostExalted?: number
  missingPrices: string[]
  /** Contas por sorteio (não exatas). */
  sampled: boolean
  explanation: string[]
}

export type PathKind = 'slam' | 'essence' | 'alchemy' | 'chaos' | 'omenExalt'

export interface CraftPath {
  id: string
  kind: PathKind
  title: string
  /** Começa de uma base normal nova (e troca de base quando der errado). Falso = continua o item atual. */
  fromScratch: boolean
  essence?: string
  /** Checklist em português. */
  checklist: string[]
}

export interface SimResult {
  runs: number
  successRate: number
  /** Chance de uma base dar certo. */
  successPerBase: number
  meanCost: number
  medianCost: number
  p90Cost: number
  /** Média de cada currency usada por execução. */
  usage: Record<string, number>
  meanBases: number
  histogram: Array<{ from: number; to: number; count: number }>
  missingPrices: string[]
  /** Motivos mais comuns para trocar de base. */
  restartReasons: Record<string, number>
}

// ---------- Telas ----------

export interface CraftingInfo {
  dataVersion: DataVersion
  rulesVersion: CurrencyRulesFile['dataVersion']
  bases: Array<{ name: string; itemClass: string; dropLevel: number }>
  currencies: Array<
    Pick<CurrencyRule, 'name' | 'action' | 'description' | 'minModLevel' | 'listOnly' | 'rarities'>
  >
  omens: Array<Pick<OmenRule, 'name' | 'appliesTo' | 'description' | 'listOnly'>>
  essences: string[]
  modsCount: number
  overridesCount: number
  files: { overrides: string; rules: string; mods: string }
}

export interface PoolEntryView {
  id: string
  name: string
  affix: Affix
  family: string
  text: string
  /** Texto em português (dicionário da Fase 1), quando existe. */
  textPt?: string
  tier: number
  level: number
  weight: number
  chance: number
  blocked?: string
  /** O mod está no perfil da build (buildProfile). */
  buildMod: boolean
  /** Peso veio de mods-overrides.json. */
  overridden: boolean
}

export interface ItemModView {
  modId: string
  text: string
  textPt?: string
  affix: Affix
  family: string
  tier: number
  fractured?: boolean
  desecrated?: boolean
}

export interface PoolView {
  entries: PoolEntryView[]
  open: { prefix: number; suffix: number }
  totalWeight: number
  itemMods: ItemModView[]
  /** Famílias com mod no perfil da build que existem nesta base. */
  buildFamilies: Array<{ family: string; label: string; affix: Affix; tiers: number }>
}

export interface OddsRow extends StepOdds {
  /** Custo esperado em Divine (quando há preço). */
  expectedCostDivine?: number
}

export interface CraftFromTextResult {
  item?: CraftItem
  unmatched?: string[]
  error?: string
}

export interface CraftRecommendationView {
  slot: string
  base: string
  itemLevel: number
  targets: Array<CraftTarget & { label: string; weight: number; affix: Affix }>
  gainPoints: number
  gainSource: 'estimativa aproximada'
  options: Array<{ path: CraftPath; sim: SimResult; costDivine: number; gainPerDivine: number }>
  currentNote?: string
}

export interface CraftJournalEntry {
  id: number
  at: number
  base: string
  pathTitle: string
  targets: CraftTarget[]
  usage: Record<string, number>
  expectedCostExalted?: number
  actualCostExalted: number
  success: boolean
  dataPatch: string
  notes?: string
}

export interface CraftJournalSummary {
  count: number
  successRate: number
  expectedTotal: number
  actualTotal: number
  ratio?: number
  advice: string
}
