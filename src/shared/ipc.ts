/**
 * Contrato da comunicação entre a interface (renderer) e o processo principal.
 *
 * A interface nunca acessa Node.js diretamente. Ela só enxerga o objeto
 * `window.api`, criado no preload com exatamente estas funções. Manter o
 * contrato num arquivo compartilhado garante que os dois lados usem os mesmos
 * tipos.
 */
import type { ParsedItem } from '../parser/types'
import type {
  BuildComparison,
  BuildProfile,
  BuildRole,
  ImportInput,
  ImportResult,
  SavedBuildInfo,
  SlotCostResult
} from './build'
import type { PobStatus, PobSwapResult } from './pob'
import type { FilterChoice, PriceResult, SearchLevel } from './price'
import type { Settings } from './settings'
import type { FarmOverview, FarmStrategy, MarketOverview, NewEntryInput, SessionSummary } from './farm'
import type {
  CraftFromTextResult,
  CraftingInfo,
  CraftItem,
  CraftJournalEntry,
  CraftJournalSummary,
  CraftPath,
  CraftRecommendationView,
  CraftTarget,
  OddsRow,
  PoolView,
  SimResult
} from './crafting'
import type {
  ConversionResult,
  ConverterData,
  HistoryItem,
  LootList,
  NewWishInput,
  WishCurrency,
  WishlistEntry
} from './extras'
import type { UpgradeHistoryEntry, UpgradeOverview, UpgradeRequest, UpgradeResult } from './upgrade'
import type { MarketSnapshot } from './market'
import type { CraftPlanSummary } from './panel'
import type { PassiveTreeData } from './tree'

/** Nomes dos canais IPC (evita strings soltas espalhadas no código). */
export const IpcChannel = {
  GetAppInfo: 'app:get-info',
  GetSettings: 'settings:get',
  SaveSettings: 'settings:save',
  PauseHotkeys: 'settings:pause-hotkeys',
  GetLeagues: 'leagues:get',
  PriceCheckText: 'price:check-text',
  PriceRefine: 'price:refine',
  OpenExternal: 'shell:open-external',
  CopyText: 'clipboard:copy-text',
  CloseOverlay: 'overlay:close',
  ClosePanel: 'panel:close',
  /** Evento main -> painel quando ele é aberto (para recarregar os dados). */
  PanelShown: 'panel:shown',
  CraftPlanSet: 'panel:craft-plan-set',
  CraftPlanGet: 'panel:craft-plan-get',
  /** Evento main -> overlay com o estado atual do price check. */
  OverlayState: 'overlay:state',
  /** Evento main -> janela principal quando um price check termina. */
  PriceChecked: 'price:checked',
  ImportBuild: 'build:import',
  ListBuilds: 'build:list',
  SetActiveBuild: 'build:set-active',
  DeleteBuild: 'build:delete',
  RenameBuild: 'build:rename',
  CompareBuilds: 'build:compare',
  PassiveTree: 'build:passive-tree',
  EstimateSlotCost: 'build:slot-cost',
  GetBuildProfile: 'build:profile-get',
  SaveBuildProfile: 'build:profile-save',
  ResetBuildProfile: 'build:profile-reset',
  ListBuildPlannerFiles: 'build:planner-files',
  GetPobStatus: 'pob:status',
  TestPob: 'pob:test',
  ChoosePobFolder: 'pob:choose-folder',
  RecalcBuildWithPob: 'pob:recalc-build',
  PobSwapItem: 'pob:swap-item',
  GetUpgradeOverview: 'upgrade:overview',
  RunUpgrade: 'upgrade:run',
  ListUpgradeHistory: 'upgrade:history-list',
  GetUpgradeHistory: 'upgrade:history-get',
  /** Evento main -> janela principal: o trade pediu para esperar (segundos). */
  RateLimitWait: 'trade:rate-limit-wait',
  GetMarket: 'farm:market',
  GetFarmOverview: 'farm:overview',
  SaveStrategy: 'farm:strategy-save',
  DeleteStrategy: 'farm:strategy-delete',
  StartFarmSession: 'farm:session-start',
  PauseFarmSession: 'farm:session-pause',
  ResumeFarmSession: 'farm:session-resume',
  FinishFarmSession: 'farm:session-finish',
  DeleteFarmSession: 'farm:session-delete',
  AddFarmMap: 'farm:add-map',
  AddFarmEntry: 'farm:add-entry',
  RemoveFarmEntry: 'farm:remove-entry',
  OpenFarmFile: 'farm:open-file',
  /** Evento main -> janela principal: a sessão de farm mudou (ex.: loot pela hotkey). */
  FarmChanged: 'farm:changed',
  CraftingInfo: 'crafting:info',
  CraftingPool: 'crafting:pool',
  CraftingSetWeight: 'crafting:set-weight',
  CraftingOdds: 'crafting:odds',
  CraftingPaths: 'crafting:paths',
  CraftingSimulate: 'crafting:simulate',
  CraftingFromText: 'crafting:from-text',
  CraftingFromLastItem: 'crafting:from-last-item',
  CraftingFromClipboard: 'crafting:from-clipboard',
  CraftingReferenceSlots: 'crafting:reference-slots',
  CraftingFromReference: 'crafting:from-reference',
  CraftingRecommend: 'crafting:recommend',
  CraftingJournal: 'crafting:journal',
  CraftingJournalAdd: 'crafting:journal-add',
  CraftingJournalRemove: 'crafting:journal-remove',
  CraftingOpenFile: 'crafting:open-file',
  CraftingReimport: 'crafting:reimport',
  /** Evento main -> janela: progresso da atualização da poe2wiki. */
  CraftingReimportProgress: 'crafting:reimport-progress',
  ExtrasConverter: 'extras:converter',
  ExtrasConvert: 'extras:convert',
  ExtrasHistory: 'extras:history',
  ExtrasHistoryDelete: 'extras:history-delete',
  ExtrasLoot: 'extras:loot',
  ExtrasMarket: 'extras:market',
  ExtrasWishlist: 'extras:wishlist',
  ExtrasWishAdd: 'extras:wish-add',
  ExtrasWishFromLast: 'extras:wish-from-last',
  ExtrasWishRemove: 'extras:wish-remove',
  ExtrasWishCheck: 'extras:wish-check',
  ExtrasWishCheckAll: 'extras:wish-check-all',
  ExtrasExportCsv: 'extras:export-csv',
  /** Evento main -> janela: progresso do "verificar todos" da wishlist. */
  ExtrasWishProgress: 'extras:wish-progress'
} as const

export interface AppInfo {
  name: string
  version: string
  electron: string
  node: string
  dataPath: string
  dictionarySize: number
}

export interface LeagueOption {
  id: string
  name: string
}

/** O que o overlay mostra. */
export type OverlayState =
  | { status: 'loading'; item?: ParsedItem; waitSeconds?: number }
  | {
      status: 'result'
      item: ParsedItem
      price: PriceResult
      /** Texto do item, para refazer a busca em outro nível. */
      text?: string
      /** Aviso extra (ex.: "somado ao loot"). */ note?: string
    }
  | { status: 'error'; message: string; item?: ParsedItem }

export interface SaveSettingsResult {
  settings: Settings
  /** Erro ao registrar o atalho (ex.: já usado por outro programa). */
  hotkeyError?: string
  /** Binds de chat que não deu para registrar, por atalho. */
  chatBindErrors?: Record<string, string>
}

/** API exposta para a interface em `window.api`. */
export interface RendererApi {
  getAppInfo(): Promise<AppInfo>
  getSettings(): Promise<Settings>
  saveSettings(patch: Partial<Settings>): Promise<SaveSettingsResult>
  /** Desliga (true) ou religa (false) os atalhos globais; devolve erro ao religar, se houver. */
  pauseHotkeys(paused: boolean): Promise<string | undefined>
  getLeagues(): Promise<LeagueOption[]>
  /** Price check de um texto colado (útil para testar sem o jogo). */
  priceCheckText(text: string): Promise<OverlayState>
  /** Refaz a busca do mesmo item: em outro nível ou, com `choices`, com os filtros marcados. */
  refinePrice(text: string, level: SearchLevel, choices?: FilterChoice[]): Promise<OverlayState>
  openExternal(url: string): Promise<void>
  copyText(text: string): Promise<void>
  closeOverlay(): Promise<void>
  /** Painel no jogo: fechar, saber quando abriu e o último plano de craft. */
  closePanel(): Promise<void>
  onPanelShown(listener: () => void): () => void
  setCraftPlan(plan: CraftPlanSummary): Promise<void>
  getCraftPlan(): Promise<CraftPlanSummary | undefined>
  onOverlayState(listener: (state: OverlayState) => void): () => void
  onPriceChecked(listener: (state: OverlayState) => void): () => void

  // Fase 2: builds
  importBuild(input: ImportInput, role: BuildRole): Promise<ImportResult>
  listBuilds(): Promise<SavedBuildInfo[]>
  setActiveBuild(id: number): Promise<void>
  deleteBuild(id: number): Promise<void>
  renameBuild(id: number, name: string): Promise<void>
  compareBuilds(): Promise<BuildComparison>
  /** Árvore de passivas (do PoB2 instalado) com os nós do personagem e da referência. */
  passiveTree(): Promise<PassiveTreeData>
  /** Preço de um item parecido com o da referência naquele slot (gasta 1 busca no trade se for raro). */
  estimateSlotCost(slot: string): Promise<SlotCostResult>
  /** Perfil de valor da build de referência ativa (gera se ainda não existir). */
  getBuildProfile(): Promise<BuildProfile | undefined>
  saveBuildProfile(profile: BuildProfile): Promise<BuildProfile>
  resetBuildProfile(): Promise<BuildProfile | undefined>
  /** Arquivos .build na pasta do Build Planner do jogo. */
  listBuildPlannerFiles(): Promise<{ folder: string; files: string[] }>

  // Fase 2b: Path of Building headless
  getPobStatus(): Promise<PobStatus>
  /** (Re)inicia o PoB com a pasta atual e devolve o status. */
  testPob(): Promise<PobStatus>
  /** Abre o seletor de pasta; devolve o caminho escolhido (ou undefined). */
  choosePobFolder(): Promise<string | undefined>
  /** Recalcula os stats da build ativa do papel com o PoB. */
  recalcBuildWithPob(role: BuildRole): Promise<{ build?: SavedBuildInfo; error?: string }>
  /** Simula o item (texto copiado do jogo) no slot do meu personagem ativo. */
  pobSwapItem(slot: string, itemText: string): Promise<{ result?: PobSwapResult; error?: string }>

  // Fase 3: agente de upgrade
  getUpgradeOverview(): Promise<UpgradeOverview>
  /** Roda o agente (gasta no máximo o limite de buscas configurado). */
  runUpgrade(request: UpgradeRequest): Promise<{ result?: UpgradeResult; error?: string }>
  listUpgradeHistory(): Promise<UpgradeHistoryEntry[]>
  getUpgradeHistory(id: number): Promise<UpgradeResult | undefined>
  /** Avisos de espera do rate limit do trade. */
  onRateLimitWait(listener: (seconds: number) => void): () => void

  // Fase 4: farm de Divines
  getMarket(): Promise<{ market?: MarketOverview; error?: string }>
  getFarmOverview(): Promise<{ overview?: FarmOverview; error?: string }>
  saveStrategy(strategy: FarmStrategy): Promise<{ error?: string }>
  deleteStrategy(id: string): Promise<{ error?: string }>
  startFarmSession(strategyId: string, character: string): Promise<FarmResult>
  pauseFarmSession(): Promise<FarmResult>
  resumeFarmSession(): Promise<FarmResult>
  finishFarmSession(): Promise<FarmResult>
  deleteFarmSession(id: number): Promise<void>
  addFarmMap(): Promise<FarmResult>
  addFarmEntry(input: NewEntryInput): Promise<FarmResult>
  removeFarmEntry(id: number): Promise<FarmResult>
  /** Abre strategies.json ou mechanics.json no editor padrão. */
  openFarmFile(which: 'strategies' | 'mechanics'): Promise<void>
  onFarmChanged(listener: () => void): () => void

  // Fase 5: crafting (só calcula; quem usa a currency no jogo é você)
  craftingInfo(): Promise<CraftingInfo>
  craftingPool(item: CraftItem, action?: { currency: string; omens?: string[] }): Promise<PoolView>
  craftingSetWeight(modId: string, weight: number | null): Promise<void>
  craftingOdds(
    item: CraftItem,
    targets: CraftTarget[]
  ): Promise<{ rows?: OddsRow[]; exaltedPerDivine?: number; status?: CraftTargetStatus[]; error?: string }>
  craftingPaths(item: CraftItem, targets: CraftTarget[]): Promise<CraftPath[]>
  craftingSimulate(
    item: CraftItem,
    targets: CraftTarget[],
    pathId: string,
    runs: number,
    basePriceExalted?: number
  ): Promise<{ result?: SimResult; exaltedPerDivine?: number; error?: string }>
  craftingFromText(text: string): Promise<CraftFromTextResult>
  /** Último item lido pelo atalho de price check (Ctrl+C no jogo). */
  craftingFromLastItem(): Promise<CraftFromTextResult>
  craftingFromClipboard(): Promise<CraftFromTextResult>
  craftingReferenceSlots(): Promise<string[]>
  craftingFromReference(slot: string): Promise<{ item?: CraftItem; targets?: CraftTarget[]; error?: string }>
  craftingRecommend(): Promise<{
    recommendations?: CraftRecommendationView[]
    exaltedPerDivine?: number
    error?: string
  }>
  craftingJournal(): Promise<{ entries: CraftJournalEntry[]; summary: CraftJournalSummary }>
  craftingJournalAdd(entry: Omit<CraftJournalEntry, 'id' | 'at' | 'dataPatch'>): Promise<void>
  craftingJournalRemove(id: number): Promise<void>
  craftingOpenFile(which: 'overrides' | 'rules'): Promise<void>
  craftingReimport(): Promise<{ error?: string }>
  onCraftingReimportProgress(listener: (msg: string) => void): () => void
  extrasConverter(): Promise<ConverterData | { error: string }>
  extrasConvert(amount: number, from: string, to: string): Promise<ConversionResult | { error: string }>
  extrasHistory(): Promise<HistoryItem[]>
  extrasHistoryDelete(item: {
    league: string
    itemName: string
    baseType: string
    rarity: string
  }): Promise<void>
  extrasLoot(minExalted: number): Promise<LootList | { error: string }>
  /** Cotações das currencies e itens mais negociados (poe.ninja). */
  extrasMarket(): Promise<MarketSnapshot | { error: string }>
  extrasWishlist(): Promise<WishlistEntry[]>
  extrasWishAdd(input: NewWishInput): Promise<WishlistEntry[] | { error: string }>
  extrasWishFromLast(maxPrice: {
    amount: number
    currency: WishCurrency
  }): Promise<WishlistEntry[] | { error: string }>
  extrasWishRemove(id: number): Promise<WishlistEntry[]>
  extrasWishCheck(id: number): Promise<WishlistEntry[] | { error: string }>
  extrasWishCheckAll(): Promise<{ entries: WishlistEntry[]; skipped: number } | { error: string }>
  extrasExportCsv(which: 'farm' | 'craft'): Promise<{ path?: string; count: number } | { error: string }>
  onExtrasWishProgress(listener: (msg: string) => void): () => void
}

export interface CraftTargetStatus {
  target: CraftTarget
  met: boolean
  modId?: string
  tier?: number
}

export interface FarmResult {
  session?: SessionSummary
  error?: string
}
