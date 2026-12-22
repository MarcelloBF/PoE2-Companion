/**
 * Processo principal do Electron: janelas, atalho global e IPC.
 *
 * Fluxo do price check pelo atalho (padrão Ctrl+D):
 *   atalho -> copia o item (Ctrl+Alt+C) -> abre o overlay "carregando"
 *   -> parser + preço -> overlay mostra o resultado.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { app, BrowserWindow, clipboard, dialog, globalShortcut, ipcMain, shell } from 'electron'
import { Translator } from '../i18n/translator'
import {
  IpcChannel,
  type AppInfo,
  type FarmResult,
  type OverlayState,
  type SaveSettingsResult
} from '../shared/ipc'
import type { Settings } from '../shared/settings'
import type { BuildProfile, BuildRole, ImportInput } from '../shared/build'
import type { UpgradeRequest } from '../shared/upgrade'
import type { FarmStrategy, NewEntryInput, SessionSummary } from '../shared/farm'
import type { CraftItem, CraftJournalEntry, CraftTarget } from '../shared/crafting'
import type { NewWishInput } from '../shared/extras'
import type { FilterChoice, PriceResult, SearchLevel } from '../shared/price'
import type { ParsedItem } from '../parser/types'
import { BuildService, buildPlannerFolder } from './buildService'
import { UpgradeService } from './upgradeService'
import { FarmService } from './farmService'
import { CraftingService } from './craftingService'
import { ExtrasService } from './extrasService'
import { copyItemUnderCursor } from './copyItem'
import { PobEngine, pobWorkerPath } from './pobEngine'
import { OverlayWindow } from './overlay'
import { PanelWindow } from './panel'
import type { CraftPlanSummary } from '../shared/panel'
import { TreeService } from './treeService'
import { createServices, friendlyError, type AppServices } from './services'
import { SettingsStore } from './settingsStore'
import { APP_ICON } from './appIcon'
import { sendChatCommand } from './chatCommand'
import { ForegroundWindow, isGameWindow } from './foreground'
import type { ChatBind } from '../shared/chatBinds'

const PRELOAD = join(__dirname, '../preload/index.js')

type HotkeyKind = 'price' | 'loot' | 'panel'

let mainWindow: BrowserWindow | undefined
let overlay: OverlayWindow
let services: AppServices
let settings: SettingsStore
const registeredHotkeys: Record<HotkeyKind, string | undefined> = {
  price: undefined,
  loot: undefined,
  panel: undefined
}
let panel: PanelWindow
/** Binds de chat registrados agora (atalho → comando). */
let chatAccelerators: string[] = []
const foreground = new ForegroundWindow()
let typingChat = false
let farm: FarmService | undefined
let crafting: CraftingService | undefined
let lastPrice: PriceResult | undefined
/** Último item lido por um atalho (para a aba Crafting usar). */
let lastParsedItem: ParsedItem | undefined
let pob: PobEngine | undefined
let checking = false

/** Carrega a interface; o "hash" escolhe a tela (#overlay ou a principal). */
function loadPage(win: BrowserWindow, hash = ''): void {
  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (!app.isPackaged && devUrl) void win.loadURL(`${devUrl}#${hash}`)
  else void win.loadFile(join(__dirname, '../renderer/index.html'), { hash })
}

function createMainWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1100,
    height: 760,
    minWidth: 820,
    minHeight: 560,
    show: false,
    backgroundColor: '#0d1117',
    title: 'PoE2 Companion',
    icon: APP_ICON,
    autoHideMenuBar: true,
    webPreferences: { preload: PRELOAD, contextIsolation: true, nodeIntegration: false, sandbox: true }
  })
  win.once('ready-to-show', () => win.show())
  // Links externos abrem no navegador padrão, nunca dentro do app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url)
    return { action: 'deny' }
  })
  loadPage(win)
  return win
}

function broadcastResult(state: OverlayState): void {
  overlay.send(state)
  mainWindow?.webContents.send(IpcChannel.PriceChecked, state)
}

/**
 * Ação dos atalhos globais. Os dois fazem só UMA ação no jogo (a cópia do item, regra 1):
 *  - price: mostra o preço no overlay;
 *  - loot: mostra o preço e soma o valor ao loot da sessão de farm aberta.
 */
async function onHotkey(kind: HotkeyKind): Promise<void> {
  // Enquanto um price check roda (ou espera o limite do trade), não copia de novo:
  // só traz o overlay de volta para a pessoa ver o andamento.
  if (checking) return overlay.showNearCursor()
  checking = true
  try {
    // Fecha o resultado anterior para ele não ficar por cima do próximo item.
    if (overlay.isVisible()) overlay.hide()
    const s = settings.get()
    // No atalho do loot (Ctrl+Shift+D) o Shift ainda está apertado: solta antes da cópia,
    // senão o jogo receberia Ctrl+Shift+C. Soltar uma tecla não é uma ação no jogo.
    const accelerator = kind === 'loot' ? s.lootHotkey : s.priceCheckHotkey
    const copy = await copyItemUnderCursor(s.copyMode, s.restoreClipboard, accelerator)
    const text = copy.text
    overlay.showNearCursor()
    if (!text) {
      const front = await foreground.title()
      logPriceFailure(
        `Nenhum item copiado. Janela na frente: "${front ?? '?'}". Atalho: ${accelerator}, modo: ${s.copyMode}. ` +
          `Clipboard no fim: ${copy.clipboardSample ? JSON.stringify(copy.clipboardSample) : '(vazio)'}`
      )
      overlay.send({
        status: 'error',
        message: 'Nenhum item copiado. Deixe o cursor sobre um item no jogo e aperte o atalho de novo.'
      })
      return
    }
    overlay.send({ status: 'loading' })
    const state = await services.runPriceCheck(text)
    if (state.status === 'result') {
      lastParsedItem = state.item
      lastPrice = state.price
    }
    if (kind === 'loot' && farm) {
      if (state.status === 'result') {
        state.note = farm.addLootFromPriceCheck(state.item, state.price)
        mainWindow?.webContents.send(IpcChannel.FarmChanged)
      } else if (state.status === 'error') {
        state.message = `${state.message} (nada foi somado ao loot)`
      }
    }
    if (state.status === 'error') logPriceFailure(state.message, text)
    broadcastResult(state)
  } catch (err) {
    logPriceFailure(err instanceof Error ? (err.stack ?? err.message) : String(err))
    throw err
  } finally {
    checking = false
  }
}

/**
 * Guarda as falhas do price check num arquivo (últimas 50), para dar para ver depois o
 * que aconteceu. Fica só no seu PC: %APPDATA%/poe2-companion/price-check-errors.log
 */
function logPriceFailure(message: string, itemText?: string): void {
  try {
    const file = join(app.getPath('userData'), 'price-check-errors.log')
    const entry = [
      `[${new Date().toLocaleString('pt-BR')}] ${message}`,
      ...(itemText
        ? itemText
            .split(/\r?\n/)
            .slice(0, 30)
            .map((l) => '    ' + l)
        : [])
    ].join('\n')
    const old = existsSync(file) ? readFileSync(file, 'utf8').split('\n\n').filter(Boolean) : []
    writeFileSync(file, [...old.slice(-49), entry].join('\n\n') + '\n\n')
  } catch {
    // o log é só ajuda; nunca atrapalha o price check
  }
}

/** Registra (ou troca) um atalho global. Devolve uma mensagem de erro se não der. */
function registerHotkey(kind: HotkeyKind, accelerator: string): string | undefined {
  const previous = registeredHotkeys[kind]
  if (previous) globalShortcut.unregister(previous)
  registeredHotkeys[kind] = undefined
  const others = (Object.keys(registeredHotkeys) as HotkeyKind[]).filter((k) => k !== kind)
  if (others.some((k) => registeredHotkeys[k] === accelerator))
    return `O atalho ${accelerator} já é usado por outro atalho do app.`
  try {
    // O atalho do painel só abre/fecha uma janela do app: não aperta nada no jogo.
    const ok = globalShortcut.register(accelerator, () =>
      kind === 'panel' ? panel.toggle() : void onHotkey(kind)
    )
    if (!ok) return `O atalho ${accelerator} já está em uso por outro programa.`
    registeredHotkeys[kind] = accelerator
    return undefined
  } catch {
    return `Atalho inválido: ${accelerator}`
  }
}

/**
 * Bind de chat: digita UM comando no chat, e só se o jogo estiver na frente
 * (senão o comando iria parar no navegador, no Discord...).
 */
async function onChatBind(command: string): Promise<void> {
  if (typingChat || checking) return
  typingChat = true
  try {
    if (!isGameWindow(await foreground.title())) return
    const err = await sendChatCommand(command, settings.get().restoreClipboard)
    if (err) console.warn(err)
  } finally {
    typingChat = false
  }
}

/** Troca todos os binds de chat. Devolve os que não deu para registrar. */
function registerChatBinds(binds: ChatBind[]): Record<string, string> {
  for (const a of chatAccelerators) globalShortcut.unregister(a)
  chatAccelerators = []
  const errors: Record<string, string> = {}
  const main = Object.values(registeredHotkeys)
  for (const b of binds) {
    if (!b.enabled) continue
    if (main.includes(b.hotkey)) {
      errors[b.hotkey] = `${b.hotkey} já é um atalho do app.`
      continue
    }
    try {
      if (globalShortcut.register(b.hotkey, () => void onChatBind(b.command))) chatAccelerators.push(b.hotkey)
      else errors[b.hotkey] = `${b.hotkey} já está em uso por outro programa.`
    } catch {
      errors[b.hotkey] = `Atalho inválido: ${b.hotkey}`
    }
  }
  if (chatAccelerators.length) foreground.warmUp()
  return errors
}

function registerIpcHandlers(): void {
  const translator = new Translator()

  ipcMain.handle(IpcChannel.GetAppInfo, (): AppInfo => ({
    name: app.getName(),
    version: app.getVersion(),
    electron: process.versions.electron,
    node: process.versions.node,
    dataPath: app.getPath('userData'),
    dictionarySize: translator.size
  }))

  ipcMain.handle(IpcChannel.GetSettings, () => settings.get())

  // Enquanto o usuário grava um atalho novo na tela, os atalhos atuais ficam desligados
  // (senão apertar Ctrl+D para testar dispararia um price check).
  ipcMain.handle(IpcChannel.PauseHotkeys, (_e, paused: boolean) => {
    if (paused) {
      globalShortcut.unregisterAll()
      registeredHotkeys.price = undefined
      registeredHotkeys.loot = undefined
      registeredHotkeys.panel = undefined
      chatAccelerators = []
      return undefined
    }
    const s = settings.get()
    const result =
      registerHotkey('price', s.priceCheckHotkey) ??
      registerHotkey('loot', s.lootHotkey) ??
      registerHotkey('panel', s.panelHotkey)
    registerChatBinds(s.chatBinds)
    return result
  })

  ipcMain.handle(IpcChannel.SaveSettings, (_e, patch: Partial<Settings>): SaveSettingsResult => {
    const before = settings.get()
    const next = settings.update(patch)
    if (next.pobFolder !== before.pobFolder) pob?.stop()
    let hotkeyError: string | undefined
    if (next.priceCheckHotkey !== before.priceCheckHotkey || !registeredHotkeys.price) {
      hotkeyError = registerHotkey('price', next.priceCheckHotkey)
    }
    if (next.lootHotkey !== before.lootHotkey || !registeredHotkeys.loot) {
      const lootError = registerHotkey('loot', next.lootHotkey)
      if (lootError) hotkeyError = hotkeyError ? `${hotkeyError} ${lootError}` : lootError
    }
    if (next.panelHotkey !== before.panelHotkey || !registeredHotkeys.panel) {
      const panelError = registerHotkey('panel', next.panelHotkey)
      if (panelError) hotkeyError = hotkeyError ? `${hotkeyError} ${panelError}` : panelError
    }
    let chatBindErrors: Record<string, string> | undefined
    if (JSON.stringify(next.chatBinds) !== JSON.stringify(before.chatBinds) || hotkeyError === undefined) {
      const errs = registerChatBinds(next.chatBinds)
      if (Object.keys(errs).length) chatBindErrors = errs
    }
    return { settings: next, hotkeyError, ...(chatBindErrors ? { chatBindErrors } : {}) }
  })

  ipcMain.handle(IpcChannel.GetLeagues, () => services.getLeagues())

  ipcMain.handle(IpcChannel.PriceCheckText, async (_e, text: string) => {
    const state = await services.runPriceCheck(text)
    mainWindow?.webContents.send(IpcChannel.PriceChecked, state)
    return state
  })

  // "Mais exato", "Mais aberto" e filtros marcados: 1 busca por clique, só no site de trade (nada no jogo).
  ipcMain.handle(
    IpcChannel.PriceRefine,
    async (_e, text: string, level: SearchLevel, choices?: FilterChoice[]): Promise<OverlayState> => {
      if (checking) return { status: 'error', message: 'Já tem uma busca em andamento. Espere ela terminar.' }
      checking = true
      try {
        const state = await services.runPriceCheck(text, level, choices)
        if (state.status === 'result') {
          lastParsedItem = state.item
          lastPrice = state.price
          mainWindow?.webContents.send(IpcChannel.PriceChecked, state)
        }
        return state
      } finally {
        checking = false
      }
    }
  )

  ipcMain.handle(IpcChannel.OpenExternal, (_e, url: string) => {
    // Só abre links do site oficial de trade e do poe.ninja.
    if (/^https:\/\/(www\.pathofexile\.com|poe\.ninja)\//.test(url)) return shell.openExternal(url)
    return undefined
  })

  ipcMain.handle(IpcChannel.CopyText, (_e, text: string) => clipboard.writeText(text))
  ipcMain.handle(IpcChannel.CloseOverlay, () => overlay.hide())
  ipcMain.handle(IpcChannel.ClosePanel, () => panel.hide())
  let craftPlan: CraftPlanSummary | undefined
  ipcMain.handle(IpcChannel.CraftPlanSet, (_e, plan: CraftPlanSummary) => {
    craftPlan = plan
  })
  ipcMain.handle(IpcChannel.CraftPlanGet, () => craftPlan)

  // Fase 2: builds
  pob = new PobEngine({
    getConfiguredFolder: () => settings.get().pobFolder,
    workerPath: pobWorkerPath(__dirname),
    headlessCacheDir: join(app.getPath('userData'), 'pob-headless'),
    fetchText: (url) => services.http.getText(url)
  })
  const builds = new BuildService(
    services,
    services.http,
    translator,
    buildPlannerFolder(app.getPath('documents')),
    pob
  )
  ipcMain.handle(IpcChannel.ImportBuild, (_e, input: ImportInput, role: BuildRole) =>
    builds.import(input, role)
  )
  ipcMain.handle(IpcChannel.ListBuilds, () => builds.store.list())
  ipcMain.handle(IpcChannel.SetActiveBuild, (_e, id: number) => builds.store.setActive(id))
  ipcMain.handle(IpcChannel.DeleteBuild, (_e, id: number) => builds.store.remove(id))
  ipcMain.handle(IpcChannel.RenameBuild, (_e, id: number, name: string) => builds.store.rename(id, name))
  ipcMain.handle(IpcChannel.CompareBuilds, () => builds.compare())
  const tree = new TreeService(builds.store, () => pob?.folder())
  ipcMain.handle(IpcChannel.PassiveTree, () =>
    tree.get().catch((err: unknown) => ({
      warnings: [],
      error: `Não consegui ler a árvore do Path of Building: ${err instanceof Error ? err.message : String(err)}`
    }))
  )
  ipcMain.handle(IpcChannel.EstimateSlotCost, (_e, slot: string) => builds.estimateSlotCost(slot))
  ipcMain.handle(IpcChannel.GetBuildProfile, () => builds.getProfile())
  ipcMain.handle(IpcChannel.SaveBuildProfile, (_e, profile: BuildProfile) => builds.saveProfile(profile))
  ipcMain.handle(IpcChannel.ResetBuildProfile, () => builds.resetProfile())
  ipcMain.handle(IpcChannel.ListBuildPlannerFiles, () => builds.listPlannerFiles())

  // Fase 2b: Path of Building headless
  ipcMain.handle(IpcChannel.GetPobStatus, () => pob?.status())
  ipcMain.handle(IpcChannel.TestPob, () => pob?.test())
  ipcMain.handle(IpcChannel.ChoosePobFolder, async () => {
    const res = await dialog.showOpenDialog(mainWindow!, {
      title: 'Pasta do Path of Building 2',
      properties: ['openDirectory']
    })
    return res.canceled ? undefined : res.filePaths[0]
  })
  ipcMain.handle(IpcChannel.RecalcBuildWithPob, (_e, role: BuildRole) => builds.recalcWithPob(role))
  ipcMain.handle(IpcChannel.PobSwapItem, (_e, slot: string, itemText: string) =>
    builds.swapItem(slot, itemText)
  )

  // Fase 3: agente de upgrade
  const upgrades = new UpgradeService(services, builds, translator, () => settings.get(), pob)
  ipcMain.handle(IpcChannel.GetUpgradeOverview, () => upgrades.overview())
  ipcMain.handle(IpcChannel.RunUpgrade, async (_e, request: UpgradeRequest) => {
    try {
      return { result: await upgrades.run(request) }
    } catch (err) {
      return { error: friendlyError(err) }
    }
  })
  ipcMain.handle(IpcChannel.ListUpgradeHistory, () => upgrades.listHistory())
  ipcMain.handle(IpcChannel.GetUpgradeHistory, (_e, id: number) => upgrades.getHistory(id))

  // Fase 4: farm de Divines
  const f = new FarmService(services, builds, app.getPath('userData'), () => settings.get().lootHotkey)
  farm = f
  const wrap =
    <A extends unknown[]>(
      fn: (...args: A) => Promise<SessionSummary | undefined> | SessionSummary | undefined
    ) =>
    async (_e: unknown, ...args: A): Promise<FarmResult> => {
      try {
        return { session: await fn(...args) }
      } catch (err) {
        return { error: friendlyError(err) }
      }
    }
  ipcMain.handle(IpcChannel.GetMarket, async () => {
    try {
      return { market: await f.market() }
    } catch (err) {
      return { error: friendlyError(err) }
    }
  })
  ipcMain.handle(IpcChannel.GetFarmOverview, async () => {
    try {
      return { overview: await f.overview() }
    } catch (err) {
      return { error: friendlyError(err) }
    }
  })
  ipcMain.handle(IpcChannel.SaveStrategy, (_e, s: FarmStrategy) => {
    try {
      f.saveStrategy(s)
      return {}
    } catch (err) {
      return { error: friendlyError(err) }
    }
  })
  ipcMain.handle(IpcChannel.DeleteStrategy, (_e, id: string) => {
    try {
      f.deleteStrategy(id)
      return {}
    } catch (err) {
      return { error: friendlyError(err) }
    }
  })
  ipcMain.handle(
    IpcChannel.StartFarmSession,
    wrap((id: string, character: string) => f.start(id, character))
  )
  ipcMain.handle(
    IpcChannel.PauseFarmSession,
    wrap(() => f.pause())
  )
  ipcMain.handle(
    IpcChannel.ResumeFarmSession,
    wrap(() => f.resume())
  )
  ipcMain.handle(
    IpcChannel.FinishFarmSession,
    wrap(() => f.finish())
  )
  ipcMain.handle(IpcChannel.DeleteFarmSession, (_e, id: number) => f.deleteSession(id))
  ipcMain.handle(
    IpcChannel.AddFarmMap,
    wrap(() => f.addMap())
  )
  ipcMain.handle(
    IpcChannel.AddFarmEntry,
    wrap((input: NewEntryInput) => f.addEntry(input))
  )
  ipcMain.handle(
    IpcChannel.RemoveFarmEntry,
    wrap((id: number) => f.removeEntry(id))
  )
  ipcMain.handle(IpcChannel.OpenFarmFile, async (_e, which: 'strategies' | 'mechanics') => {
    await shell.openPath(which === 'strategies' ? f.strategiesFile : f.mechanicsFile)
  })

  // Fase 5: crafting
  const c = new CraftingService(
    services,
    builds,
    f,
    translator,
    app.getPath('userData'),
    join(__dirname, 'craftWorker.js')
  )
  crafting = c
  const guard =
    <A extends unknown[], R extends object>(fn: (...args: A) => Promise<R> | R) =>
    async (_e: unknown, ...args: A): Promise<R | { error: string }> => {
      try {
        return await fn(...args)
      } catch (err) {
        return { error: friendlyError(err) }
      }
    }
  ipcMain.handle(IpcChannel.CraftingInfo, () => c.info())
  ipcMain.handle(
    IpcChannel.CraftingPool,
    (_e, item: CraftItem, action?: { currency: string; omens?: string[] }) => c.pool(item, action)
  )
  ipcMain.handle(IpcChannel.CraftingSetWeight, (_e, modId: string, weight: number | null) =>
    c.setWeight(modId, weight)
  )
  ipcMain.handle(
    IpcChannel.CraftingOdds,
    guard(async (item: CraftItem, targets: CraftTarget[]) => ({
      ...(await c.odds(item, targets)),
      status: c.status(item, targets)
    }))
  )
  ipcMain.handle(IpcChannel.CraftingPaths, (_e, item: CraftItem, targets: CraftTarget[]) =>
    c.paths(item, targets)
  )
  ipcMain.handle(
    IpcChannel.CraftingSimulate,
    guard((item: CraftItem, targets: CraftTarget[], pathId: string, runs: number, basePrice?: number) =>
      c.simulate(item, targets, pathId, runs, basePrice)
    )
  )
  ipcMain.handle(IpcChannel.CraftingFromText, (_e, text: string) => c.fromText(text))
  ipcMain.handle(IpcChannel.CraftingFromLastItem, () =>
    lastParsedItem
      ? c.fromParsed(lastParsedItem)
      : { error: 'Nenhum item lido ainda. Use o atalho de price check sobre o item no jogo.' }
  )
  ipcMain.handle(IpcChannel.CraftingFromClipboard, async () => c.fromText(await clipboard.readText()))
  ipcMain.handle(IpcChannel.CraftingReferenceSlots, () => c.referenceSlots())
  ipcMain.handle(IpcChannel.CraftingFromReference, (_e, slot: string) => c.fromReference(slot))
  ipcMain.handle(
    IpcChannel.CraftingRecommend,
    guard(() => c.recommend())
  )
  ipcMain.handle(IpcChannel.CraftingJournal, () => c.journalList())
  ipcMain.handle(
    IpcChannel.CraftingJournalAdd,
    (_e, entry: Omit<CraftJournalEntry, 'id' | 'at' | 'dataPatch'>) => c.journalAdd(entry)
  )
  ipcMain.handle(IpcChannel.CraftingJournalRemove, (_e, id: number) => c.journal.remove(id))
  ipcMain.handle(IpcChannel.CraftingOpenFile, async (_e, which: 'overrides' | 'rules') => {
    await shell.openPath(which === 'overrides' ? c.overridesFile : c.rulesFile)
  })
  ipcMain.handle(
    IpcChannel.CraftingReimport,
    guard(() => c.reimport((msg) => mainWindow?.webContents.send(IpcChannel.CraftingReimportProgress, msg)))
  )

  // Fase 6: extras
  const x = new ExtrasService(
    services,
    settings,
    f,
    () => crafting,
    () => mainWindow ?? undefined
  )
  ipcMain.handle(
    IpcChannel.ExtrasConverter,
    guard(() => x.converter())
  )
  ipcMain.handle(
    IpcChannel.ExtrasConvert,
    guard((amount: number, from: string, to: string) => x.convert(amount, from, to))
  )
  ipcMain.handle(IpcChannel.ExtrasHistory, () => x.history())
  ipcMain.handle(
    IpcChannel.ExtrasHistoryDelete,
    (_e, item: { league: string; itemName: string; baseType: string; rarity: string }) =>
      x.deleteHistory(item)
  )
  ipcMain.handle(
    IpcChannel.ExtrasLoot,
    guard((minExalted: number) => x.loot(minExalted))
  )
  ipcMain.handle(
    IpcChannel.ExtrasMarket,
    guard(() => x.market())
  )
  ipcMain.handle(IpcChannel.ExtrasWishlist, () => x.wishlist())
  ipcMain.handle(
    IpcChannel.ExtrasWishAdd,
    guard((input: NewWishInput) => x.addWish(input))
  )
  ipcMain.handle(
    IpcChannel.ExtrasWishFromLast,
    guard((maxPrice: NewWishInput['maxPrice']) => {
      if (!lastParsedItem) throw new Error('Nenhum item consultado ainda. Faça um price check primeiro.')
      return x.addWishFromItem(lastParsedItem, lastPrice, maxPrice)
    })
  )
  ipcMain.handle(IpcChannel.ExtrasWishRemove, (_e, id: number) => x.removeWish(id))
  ipcMain.handle(
    IpcChannel.ExtrasWishCheck,
    guard((id: number) => x.checkWish(id))
  )
  ipcMain.handle(
    IpcChannel.ExtrasWishCheckAll,
    guard(() => x.checkAll((msg) => mainWindow?.webContents.send(IpcChannel.ExtrasWishProgress, msg)))
  )
  ipcMain.handle(
    IpcChannel.ExtrasExportCsv,
    guard((which: 'farm' | 'craft') => x.exportCsv(which))
  )
}

// Garante uma única instância do app (duas instâncias brigariam pelo atalho).
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    mainWindow?.show()
    mainWindow?.focus()
  })

  // Agrupa as janelas sob o nosso ícone na barra de tarefas do Windows.
  if (process.platform === 'win32') app.setAppUserModelId('poe2-companion')
  void app.whenReady().then(() => {
    settings = new SettingsStore(join(app.getPath('userData'), 'settings.json'))
    services = createServices({
      dataPath: app.getPath('userData'),
      appVersion: app.getVersion(),
      settings,
      onRateLimitWait: (seconds) => {
        overlay.send({ status: 'loading', waitSeconds: seconds })
        mainWindow?.webContents.send(IpcChannel.RateLimitWait, seconds)
      }
    })
    overlay = new OverlayWindow(PRELOAD, loadPage)
    panel = new PanelWindow(PRELOAD, loadPage)
    registerIpcHandlers()
    for (const err of [
      registerHotkey('price', settings.get().priceCheckHotkey),
      registerHotkey('loot', settings.get().lootHotkey),
      registerHotkey('panel', settings.get().panelHotkey)
    ])
      if (err) console.warn(err)
    for (const err of Object.values(registerChatBinds(settings.get().chatBinds))) console.warn(err)
    foreground.warmUp()
    mainWindow = createMainWindow()
    mainWindow.on('closed', () => {
      mainWindow = undefined
      app.quit()
    })
  })

  // O painel só esconde ao fechar; na saída do app ele precisa fechar de verdade.
  app.on('before-quit', () => panel?.destroy())

  app.on('will-quit', () => {
    crafting?.dispose()
    foreground.dispose()
    globalShortcut.unregisterAll()
    pob?.stop()
    services?.db.close()
  })
}
