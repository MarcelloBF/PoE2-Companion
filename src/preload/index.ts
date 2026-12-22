/**
 * Preload: roda antes da interface, com acesso limitado ao Electron.
 * Expõe para a página apenas as funções do contrato `RendererApi`.
 */
import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { IpcChannel, type OverlayState, type RendererApi } from '../shared/ipc'

/** Assina um evento do main e devolve a função para cancelar a assinatura. */
function subscribe<T = OverlayState>(channel: string, listener: (payload: T) => void): () => void {
  const handler = (_e: IpcRendererEvent, payload: T) => listener(payload)
  ipcRenderer.on(channel, handler)
  return () => ipcRenderer.removeListener(channel, handler)
}

const api: RendererApi = {
  getAppInfo: () => ipcRenderer.invoke(IpcChannel.GetAppInfo),
  getSettings: () => ipcRenderer.invoke(IpcChannel.GetSettings),
  saveSettings: (patch) => ipcRenderer.invoke(IpcChannel.SaveSettings, patch),
  pauseHotkeys: (paused) => ipcRenderer.invoke(IpcChannel.PauseHotkeys, paused),
  getLeagues: () => ipcRenderer.invoke(IpcChannel.GetLeagues),
  priceCheckText: (text) => ipcRenderer.invoke(IpcChannel.PriceCheckText, text),
  refinePrice: (text, level, choices) => ipcRenderer.invoke(IpcChannel.PriceRefine, text, level, choices),
  openExternal: (url) => ipcRenderer.invoke(IpcChannel.OpenExternal, url),
  copyText: (text) => ipcRenderer.invoke(IpcChannel.CopyText, text),
  closeOverlay: () => ipcRenderer.invoke(IpcChannel.CloseOverlay),
  closePanel: () => ipcRenderer.invoke(IpcChannel.ClosePanel),
  onPanelShown: (listener) => subscribe(IpcChannel.PanelShown, listener),
  setCraftPlan: (plan) => ipcRenderer.invoke(IpcChannel.CraftPlanSet, plan),
  getCraftPlan: () => ipcRenderer.invoke(IpcChannel.CraftPlanGet),
  onOverlayState: (listener) => subscribe(IpcChannel.OverlayState, listener),
  onPriceChecked: (listener) => subscribe(IpcChannel.PriceChecked, listener),
  importBuild: (input, role) => ipcRenderer.invoke(IpcChannel.ImportBuild, input, role),
  listBuilds: () => ipcRenderer.invoke(IpcChannel.ListBuilds),
  setActiveBuild: (id) => ipcRenderer.invoke(IpcChannel.SetActiveBuild, id),
  deleteBuild: (id) => ipcRenderer.invoke(IpcChannel.DeleteBuild, id),
  renameBuild: (id, name) => ipcRenderer.invoke(IpcChannel.RenameBuild, id, name),
  compareBuilds: () => ipcRenderer.invoke(IpcChannel.CompareBuilds),
  passiveTree: () => ipcRenderer.invoke(IpcChannel.PassiveTree),
  estimateSlotCost: (slot) => ipcRenderer.invoke(IpcChannel.EstimateSlotCost, slot),
  getBuildProfile: () => ipcRenderer.invoke(IpcChannel.GetBuildProfile),
  saveBuildProfile: (profile) => ipcRenderer.invoke(IpcChannel.SaveBuildProfile, profile),
  resetBuildProfile: () => ipcRenderer.invoke(IpcChannel.ResetBuildProfile),
  listBuildPlannerFiles: () => ipcRenderer.invoke(IpcChannel.ListBuildPlannerFiles),
  getPobStatus: () => ipcRenderer.invoke(IpcChannel.GetPobStatus),
  testPob: () => ipcRenderer.invoke(IpcChannel.TestPob),
  choosePobFolder: () => ipcRenderer.invoke(IpcChannel.ChoosePobFolder),
  recalcBuildWithPob: (role) => ipcRenderer.invoke(IpcChannel.RecalcBuildWithPob, role),
  pobSwapItem: (slot, itemText) => ipcRenderer.invoke(IpcChannel.PobSwapItem, slot, itemText),
  getUpgradeOverview: () => ipcRenderer.invoke(IpcChannel.GetUpgradeOverview),
  runUpgrade: (request) => ipcRenderer.invoke(IpcChannel.RunUpgrade, request),
  listUpgradeHistory: () => ipcRenderer.invoke(IpcChannel.ListUpgradeHistory),
  getUpgradeHistory: (id) => ipcRenderer.invoke(IpcChannel.GetUpgradeHistory, id),
  onRateLimitWait: (listener) => subscribe<number>(IpcChannel.RateLimitWait, listener),
  getMarket: () => ipcRenderer.invoke(IpcChannel.GetMarket),
  getFarmOverview: () => ipcRenderer.invoke(IpcChannel.GetFarmOverview),
  saveStrategy: (s) => ipcRenderer.invoke(IpcChannel.SaveStrategy, s),
  deleteStrategy: (id) => ipcRenderer.invoke(IpcChannel.DeleteStrategy, id),
  startFarmSession: (id, character) => ipcRenderer.invoke(IpcChannel.StartFarmSession, id, character),
  pauseFarmSession: () => ipcRenderer.invoke(IpcChannel.PauseFarmSession),
  resumeFarmSession: () => ipcRenderer.invoke(IpcChannel.ResumeFarmSession),
  finishFarmSession: () => ipcRenderer.invoke(IpcChannel.FinishFarmSession),
  deleteFarmSession: (id) => ipcRenderer.invoke(IpcChannel.DeleteFarmSession, id),
  addFarmMap: () => ipcRenderer.invoke(IpcChannel.AddFarmMap),
  addFarmEntry: (input) => ipcRenderer.invoke(IpcChannel.AddFarmEntry, input),
  removeFarmEntry: (id) => ipcRenderer.invoke(IpcChannel.RemoveFarmEntry, id),
  openFarmFile: (which) => ipcRenderer.invoke(IpcChannel.OpenFarmFile, which),
  onFarmChanged: (listener) => subscribe<void>(IpcChannel.FarmChanged, listener),
  craftingInfo: () => ipcRenderer.invoke(IpcChannel.CraftingInfo),
  craftingPool: (item, action) => ipcRenderer.invoke(IpcChannel.CraftingPool, item, action),
  craftingSetWeight: (modId, weight) => ipcRenderer.invoke(IpcChannel.CraftingSetWeight, modId, weight),
  craftingOdds: (item, targets) => ipcRenderer.invoke(IpcChannel.CraftingOdds, item, targets),
  craftingPaths: (item, targets) => ipcRenderer.invoke(IpcChannel.CraftingPaths, item, targets),
  craftingSimulate: (item, targets, pathId, runs, basePrice) =>
    ipcRenderer.invoke(IpcChannel.CraftingSimulate, item, targets, pathId, runs, basePrice),
  craftingFromText: (text) => ipcRenderer.invoke(IpcChannel.CraftingFromText, text),
  craftingFromLastItem: () => ipcRenderer.invoke(IpcChannel.CraftingFromLastItem),
  craftingFromClipboard: () => ipcRenderer.invoke(IpcChannel.CraftingFromClipboard),
  craftingReferenceSlots: () => ipcRenderer.invoke(IpcChannel.CraftingReferenceSlots),
  craftingFromReference: (slot) => ipcRenderer.invoke(IpcChannel.CraftingFromReference, slot),
  craftingRecommend: () => ipcRenderer.invoke(IpcChannel.CraftingRecommend),
  craftingJournal: () => ipcRenderer.invoke(IpcChannel.CraftingJournal),
  craftingJournalAdd: (entry) => ipcRenderer.invoke(IpcChannel.CraftingJournalAdd, entry),
  craftingJournalRemove: (id) => ipcRenderer.invoke(IpcChannel.CraftingJournalRemove, id),
  craftingOpenFile: (which) => ipcRenderer.invoke(IpcChannel.CraftingOpenFile, which),
  craftingReimport: () => ipcRenderer.invoke(IpcChannel.CraftingReimport),
  onCraftingReimportProgress: (listener) => subscribe<string>(IpcChannel.CraftingReimportProgress, listener),
  extrasConverter: () => ipcRenderer.invoke(IpcChannel.ExtrasConverter),
  extrasConvert: (amount, from, to) => ipcRenderer.invoke(IpcChannel.ExtrasConvert, amount, from, to),
  extrasHistory: () => ipcRenderer.invoke(IpcChannel.ExtrasHistory),
  extrasHistoryDelete: (item) => ipcRenderer.invoke(IpcChannel.ExtrasHistoryDelete, item),
  extrasLoot: (minExalted) => ipcRenderer.invoke(IpcChannel.ExtrasLoot, minExalted),
  extrasMarket: () => ipcRenderer.invoke(IpcChannel.ExtrasMarket),
  extrasWishlist: () => ipcRenderer.invoke(IpcChannel.ExtrasWishlist),
  extrasWishAdd: (input) => ipcRenderer.invoke(IpcChannel.ExtrasWishAdd, input),
  extrasWishFromLast: (maxPrice) => ipcRenderer.invoke(IpcChannel.ExtrasWishFromLast, maxPrice),
  extrasWishRemove: (id) => ipcRenderer.invoke(IpcChannel.ExtrasWishRemove, id),
  extrasWishCheck: (id) => ipcRenderer.invoke(IpcChannel.ExtrasWishCheck, id),
  extrasWishCheckAll: () => ipcRenderer.invoke(IpcChannel.ExtrasWishCheckAll),
  extrasExportCsv: (which) => ipcRenderer.invoke(IpcChannel.ExtrasExportCsv, which),
  onExtrasWishProgress: (listener) => subscribe<string>(IpcChannel.ExtrasWishProgress, listener)
}

contextBridge.exposeInMainWorld('api', api)
