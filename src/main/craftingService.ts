/**
 * Serviço de crafting (Fase 5) no processo principal.
 *
 * Arquivos na pasta de dados do app (crafting/):
 *   mods.json            dados importados da poe2wiki pelo botão "Atualizar" (se existir, vale mais que o embutido)
 *   mods-overrides.json  seus pesos corrigidos (nunca apagado ao reimportar)
 *   currency-rules.json  regras de cada currency e omen (editável; criado a partir do padrão)
 *
 * Nada aqui usa currency no jogo: só calcula. Preços do poe.ninja vêm pelo cache (regra 3).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Worker } from 'node:worker_threads'
import { candidatePaths } from '../crafting/pathPlanner'
import { buildPool, createCraftData, sortPool, type CraftData, type PoolOptions } from '../crafting/modPool'
import { stepOdds } from '../crafting/odds'
import { addPoolOptions, resolveAction, targetStatus } from '../crafting/craftOps'
import { buildModsFile, cargoQueryAll, IMPORT_QUERIES } from '../crafting/importer'
import { itemFromParsed, modTemplates } from '../crafting/itemMatch'
import { CraftJournal, type JournalInput } from '../crafting/journal'
import type { SlotInput } from '../crafting/recommender'
import type { WorkerRequest } from '../crafting/simulator.worker'
import defaultMods from '../data/crafting/mods.json'
import defaultRules from '../data/crafting/currency-rules.json'
import type { Translator } from '../i18n/translator'
import { parseItem } from '../parser/itemParser'
import type { ParsedItem } from '../parser/types'
import type {
  CraftFromTextResult,
  CraftingInfo,
  CraftItem,
  CraftJournalEntry,
  CraftJournalSummary,
  CraftPath,
  CraftRecommendationView,
  CraftTarget,
  CurrencyRulesFile,
  ModOverrides,
  ModsFile,
  OddsRow,
  PoolView,
  SimResult
} from '../shared/crafting'
import type { BuildService } from './buildService'
import type { FarmService } from './farmService'
import type { AppServices } from './services'

/** Mensagem para o worker, sem o id (que o serviço põe). */
type WorkerMessage = WorkerRequest extends infer R ? (R extends unknown ? Omit<R, 'id'> : never) : never

export class CraftingService {
  readonly journal: CraftJournal
  private readonly dir: string
  private data!: CraftData
  private rules!: CurrencyRulesFile
  private worker: Worker | undefined
  private workerReady: Promise<void> | undefined
  private nextId = 1
  private readonly pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>()

  constructor(
    private readonly services: AppServices,
    private readonly builds: BuildService,
    private readonly farm: FarmService,
    private readonly translator: Translator,
    dataPath: string,
    private readonly workerPath: string
  ) {
    this.journal = new CraftJournal(services.db)
    this.dir = join(dataPath, 'crafting')
    mkdirSync(this.dir, { recursive: true })
    if (!existsSync(this.rulesFile))
      writeFileSync(this.rulesFile, JSON.stringify(defaultRules, null, 2), 'utf8')
    if (!existsSync(this.overridesFile))
      writeFileSync(
        this.overridesFile,
        JSON.stringify(
          {
            weights: {},
            notes: { _leia: 'Peso por id de mod. Padrão de todo mod = 1000. 0 = nunca aparece.' }
          },
          null,
          2
        ),
        'utf8'
      )
    this.reload()
  }

  get rulesFile(): string {
    return join(this.dir, 'currency-rules.json')
  }
  get overridesFile(): string {
    return join(this.dir, 'mods-overrides.json')
  }
  get modsFile(): string {
    return join(this.dir, 'mods.json')
  }

  /** Relê os arquivos (depois de editar ou reimportar). */
  reload(): void {
    const file = existsSync(this.modsFile)
      ? (JSON.parse(readFileSync(this.modsFile, 'utf8')) as ModsFile)
      : (defaultMods as unknown as ModsFile)
    this.data = createCraftData(file, this.readOverrides())
    this.rules = this.readRules()
    this.workerReady = undefined
  }

  private readOverrides(): ModOverrides {
    try {
      const raw = JSON.parse(readFileSync(this.overridesFile, 'utf8')) as Partial<ModOverrides>
      const weights: Record<string, number> = {}
      for (const [k, v] of Object.entries(raw.weights ?? {}))
        if (typeof v === 'number' && v >= 0) weights[k] = v
      return { weights, ...(raw.notes ? { notes: raw.notes } : {}) }
    } catch {
      return { weights: {} }
    }
  }

  private readRules(): CurrencyRulesFile {
    try {
      const r = JSON.parse(readFileSync(this.rulesFile, 'utf8')) as CurrencyRulesFile
      if (Array.isArray(r.currencies) && Array.isArray(r.omens) && r.limits) return r
    } catch {
      /* arquivo com erro: usa o padrão */
    }
    return defaultRules as unknown as CurrencyRulesFile
  }

  info(): CraftingInfo {
    const f = this.data.file
    return {
      dataVersion: f.dataVersion,
      rulesVersion: this.rules.dataVersion,
      bases: f.bases.map(({ name, itemClass, dropLevel }) => ({ name, itemClass, dropLevel })),
      currencies: this.rules.currencies.map(
        ({ name, action, description, minModLevel, listOnly, rarities }) => ({
          name,
          action,
          description,
          rarities,
          ...(minModLevel ? { minModLevel } : {}),
          ...(listOnly ? { listOnly } : {})
        })
      ),
      omens: this.rules.omens.map(({ name, appliesTo, description, listOnly }) => ({
        name,
        appliesTo,
        description,
        ...(listOnly ? { listOnly } : {})
      })),
      essences: f.essences.map((e) => e.name),
      modsCount: f.mods.length,
      overridesCount: Object.keys(this.data.overrides.weights).length,
      files: { overrides: this.overridesFile, rules: this.rulesFile, mods: this.modsFile }
    }
  }

  // ---------- Pool ----------

  private translate(text: string): string | undefined {
    const lines = text.split(' / ')
    const out: string[] = []
    for (const line of lines) {
      const tpl = modTemplates(line)[0]
      const pt = tpl ? this.translator.translateTemplate(tpl) : undefined
      if (!pt) return undefined
      const ranges = [...line.matchAll(/\((-?[\d.]+)-(-?[\d.]+)\)|(?<![A-Za-z(-])(\d+(?:\.\d+)?)/g)].map(
        (m) => m[3] ?? `${m[1]}–${m[2]}`
      )
      let i = 0
      out.push(pt.replace(/(\+?)#/g, (_m, plus: string) => `${plus}${ranges[i++] ?? '#'}`))
    }
    return out.join(' / ')
  }

  private profileTemplates(): Map<string, string> {
    const profile = this.builds.getProfile()
    return new Map((profile?.weights ?? []).filter((w) => w.weight > 0).map((w) => [w.template, w.label]))
  }

  pool(item: CraftItem, action?: { currency: string; omens?: string[] }): PoolView {
    // Item normal não tem slot: mostra o que pode vir no próximo passo (como mágico).
    let opts: PoolOptions = item.rarity === 'normal' ? { rarity: 'magic' } : {}
    if (action) {
      const r = resolveAction(this.data, this.rules, item, action)
      if (r.ok) opts = addPoolOptions(r.action)
    }
    const base = this.data.base(item.base)
    const buildTpl = this.profileTemplates()
    const pool = buildPool(this.data, this.rules, item, opts)
    const isBuild = (text: string) => modTemplates(text).some((t) => buildTpl.has(t))
    const entries = sortPool(pool.entries).map((e) => {
      const textPt = this.translate(e.mod.text)
      return {
        id: e.mod.id,
        name: e.mod.name,
        affix: e.mod.affix,
        family: e.mod.family,
        text: e.mod.text,
        ...(textPt ? { textPt } : {}),
        tier: e.tier,
        level: e.mod.level,
        weight: e.weight,
        chance: e.chance,
        ...(e.blocked ? { blocked: e.blocked } : {}),
        buildMod: isBuild(e.mod.text),
        overridden: this.data.overrides.weights[e.mod.id] !== undefined
      }
    })
    const families = new Map<string, PoolView['buildFamilies'][number]>()
    if (base) {
      for (const m of this.data.spawnable(base)) {
        const tpl = modTemplates(m.text)
        const label = tpl.length === 1 ? buildTpl.get(tpl[0]!) : undefined
        if (!label || families.has(m.family)) continue
        families.set(m.family, {
          family: m.family,
          label,
          affix: m.affix,
          tiers: this.data.familyTiers(base, m.family, m.affix).filter((x) => x.level <= item.itemLevel)
            .length
        })
      }
    }
    return {
      entries,
      open: pool.open,
      totalWeight: pool.totalWeight,
      itemMods: item.mods.flatMap((m) => {
        const mod = this.data.mod(m.modId)
        if (!mod || !base) return []
        const textPt = this.translate(mod.text)
        return [
          {
            modId: mod.id,
            text: mod.text,
            ...(textPt ? { textPt } : {}),
            affix: mod.affix,
            family: mod.family,
            tier: entries.find((e) => e.id === mod.id)?.tier ?? 0,
            ...(m.fractured ? { fractured: true } : {}),
            ...(m.desecrated ? { desecrated: true } : {})
          }
        ]
      }),
      buildFamilies: [...families.values()]
    }
  }

  /** Salva (ou apaga, com null) o peso de um mod em mods-overrides.json. */
  setWeight(modId: string, weight: number | null): void {
    const current = this.readOverrides()
    if (weight === null) delete current.weights[modId]
    else current.weights[modId] = Math.max(0, Math.round(weight))
    writeFileSync(this.overridesFile, JSON.stringify(current, null, 2), 'utf8')
    this.reload()
  }

  // ---------- Preços ----------

  private async prices(): Promise<{ prices: Record<string, number>; exaltedPerDivine: number }> {
    const league = await this.services.resolveLeague()
    const index = await this.farm.priceIndex(league)
    const perDivine = index.exaltedPerDivine ?? 0
    const prices: Record<string, number> = {}
    const names = [
      ...this.rules.currencies.map((c) => c.name),
      ...this.rules.omens.map((o) => o.name),
      ...this.data.file.essences.map((e) => e.name)
    ]
    for (const n of names) {
      const d = index.divine(n)
      if (d !== undefined && perDivine) prices[n] = d * perDivine
    }
    return { prices, exaltedPerDivine: perDivine }
  }

  // ---------- Calculadora ----------

  async odds(
    item: CraftItem,
    targets: CraftTarget[]
  ): Promise<{ rows: OddsRow[]; exaltedPerDivine: number }> {
    const { prices, exaltedPerDivine } = await this.prices()
    const actions: Array<{ currency: string; omens?: string[] }> = []
    for (const c of this.rules.currencies) {
      if (c.listOnly) continue
      actions.push({ currency: c.name })
      for (const o of this.rules.omens)
        if (
          !o.listOnly &&
          o.appliesTo === c.action &&
          (c.action === 'exalt' || c.action === 'chaos' || c.action === 'annul')
        )
          actions.push({ currency: c.name, omens: [o.name] })
    }
    for (const e of this.data.file.essences) actions.push({ currency: e.name })
    const rows: OddsRow[] = []
    for (const a of actions) {
      const r = stepOdds(this.data, this.rules, item, targets, a, prices)
      if (!r.applicable) continue
      rows.push({
        ...r,
        ...(r.expectedCostExalted !== undefined && exaltedPerDivine
          ? { expectedCostDivine: r.expectedCostExalted / exaltedPerDivine }
          : {})
      })
    }
    rows.sort(
      (a, b) =>
        (b.pHit > 0 ? 1 : 0) - (a.pHit > 0 ? 1 : 0) ||
        (a.expectedCostExalted ?? Infinity) - (b.expectedCostExalted ?? Infinity) ||
        b.pHit - a.pHit
    )
    return { rows, exaltedPerDivine }
  }

  status(item: CraftItem, targets: CraftTarget[]) {
    return targetStatus(this.data, item, targets)
  }

  paths(item: CraftItem, targets: CraftTarget[]): CraftPath[] {
    return candidatePaths(this.data, this.rules, item, targets)
  }

  async simulate(
    item: CraftItem,
    targets: CraftTarget[],
    pathId: string,
    runs: number,
    basePriceExalted?: number
  ): Promise<{ result: SimResult; exaltedPerDivine: number }> {
    const path = this.paths(item, targets).find((p) => p.id === pathId)
    if (!path) throw new Error('Caminho não encontrado.')
    const { prices, exaltedPerDivine } = await this.prices()
    const result = (await this.call({
      type: 'simulate',
      item,
      targets,
      path,
      runs: Math.max(1000, Math.min(100_000, Math.round(runs))),
      seed: Date.now() % 100_000,
      prices,
      ...(basePriceExalted !== undefined ? { basePriceExalted } : {})
    })) as SimResult
    return { result, exaltedPerDivine }
  }

  // ---------- Entrada ----------

  fromText(text: string): CraftFromTextResult {
    let parsed: ParsedItem
    try {
      parsed = parseItem(text)
    } catch (err) {
      return { error: `Não consegui ler o item: ${(err as Error).message}` }
    }
    return this.fromParsed(parsed)
  }

  fromParsed(parsed: ParsedItem): CraftFromTextResult {
    const r = itemFromParsed(this.data, parsed)
    if (r.error) return { error: r.error }
    return { item: r.item, unmatched: r.unmatched }
  }

  /** Objetivo a partir do item de um slot da build de referência: os mods dele, no tier que ele tem. */
  fromReference(slot: string): { item?: CraftItem; targets?: CraftTarget[]; error?: string } {
    const ref = this.builds.store.active('reference')
    const parsed = ref?.build.slots.find((s) => s.slot === slot)?.item
    if (!parsed) return { error: 'Esse slot não tem item na build de referência.' }
    const r = itemFromParsed(this.data, parsed)
    if (r.error) return { error: r.error }
    const status = targetStatus(
      this.data,
      r.item,
      r.item.mods.map((m) => ({ family: this.data.mod(m.modId)!.family, maxTier: 99, required: true }))
    )
    const targets = status.map((s) => ({ family: s.target.family, maxTier: s.tier ?? 1, required: true }))
    return {
      item: { ...r.item, rarity: 'normal', mods: [], itemLevel: Math.max(r.item.itemLevel, 1) },
      targets
    }
  }

  referenceSlots(): string[] {
    const ref = this.builds.store.active('reference')
    return (ref?.build.slots ?? [])
      .filter((s) => s.item && this.data.base(s.item.baseType))
      .map((s) => s.slot)
  }

  // ---------- O que craftar ----------

  async recommend(
    runs = 1500
  ): Promise<{ recommendations?: CraftRecommendationView[]; exaltedPerDivine?: number; error?: string }> {
    const profile = this.builds.getProfile()
    if (!profile)
      return {
        error:
          'Importe uma build de referência primeiro (aba Personagem): o perfil dela diz quais mods valem.'
      }
    const character = this.builds.store.active('character')?.build
    const reference = this.builds.store.active('reference')?.build
    const source = character ?? reference
    const slots: SlotInput[] = []
    for (const s of source?.slots ?? []) {
      const item = s.item
      if (!item || !this.data.base(item.baseType)) continue
      if (item.rarity === 'Unique') continue
      slots.push({
        slot: s.slot,
        base: item.baseType,
        itemLevel: Math.max(item.itemLevel ?? 82, 1),
        ...(character ? { current: item } : {})
      })
    }
    if (!slots.length) return { error: 'Nenhum slot com base craftável na build.' }
    const { prices, exaltedPerDivine } = await this.prices()
    const recommendations = (await this.call({
      type: 'recommend',
      profile,
      slots,
      prices,
      exaltedPerDivine,
      runs
    })) as CraftRecommendationView[]
    return { recommendations, exaltedPerDivine }
  }

  // ---------- Diário ----------

  journalList(): { entries: CraftJournalEntry[]; summary: CraftJournalSummary } {
    return { entries: this.journal.list(), summary: this.journal.summary() }
  }

  journalAdd(input: Omit<JournalInput, 'dataPatch'>): void {
    this.journal.add({ ...input, dataPatch: this.data.file.dataVersion.patch })
  }

  // ---------- Atualizar dados da poe2wiki ----------

  async reimport(onProgress: (msg: string) => void): Promise<{ error?: string }> {
    try {
      const fetcher = async (url: string) => (await this.services.http.request<unknown>(url)).data
      const rows: Record<string, Array<Record<string, string | null>>> = {}
      for (const key of ['mods', 'stats', 'weights', 'bases', 'essences'] as const) {
        rows[key] = await cargoQueryAll(fetcher, IMPORT_QUERIES[key], {
          onPage: (n) => onProgress(`${key}: ${n} linhas`)
        })
        await new Promise((r) => setTimeout(r, 1500))
      }
      const version = await cargoQueryAll(fetcher, IMPORT_QUERIES.version, { pageSize: 1, maxRows: 1 })
      const file = buildModsFile(
        {
          mods: rows['mods']!,
          stats: rows['stats']!,
          weights: rows['weights']!,
          bases: rows['bases']!,
          essences: rows['essences']!,
          ...(version[0] ? { version: version[0] } : {})
        },
        new Date().toISOString()
      )
      if (file.mods.length < 500)
        return { error: `A wiki devolveu poucos mods (${file.mods.length}); nada foi trocado.` }
      writeFileSync(this.modsFile, JSON.stringify(file), 'utf8')
      this.reload()
      return {}
    } catch (err) {
      return { error: (err as Error).message }
    }
  }

  // ---------- Worker ----------

  private ensureWorker(): Promise<void> {
    if (!this.worker) {
      this.worker = new Worker(this.workerPath)
      this.worker.on('message', (msg: { id: number; result?: unknown; error?: string }) => {
        const p = this.pending.get(msg.id)
        if (!p) return
        this.pending.delete(msg.id)
        if (msg.error) p.reject(new Error(msg.error))
        else p.resolve(msg.result)
      })
      this.worker.on('error', (err: unknown) => {
        const error = err instanceof Error ? err : new Error(String(err))
        for (const p of this.pending.values()) p.reject(error)
        this.pending.clear()
        this.worker = undefined
        this.workerReady = undefined
      })
    }
    if (!this.workerReady) {
      this.workerReady = this.post({
        type: 'data',
        file: this.data.file,
        overrides: this.data.overrides,
        rules: this.rules
      }).then(() => undefined)
    }
    return this.workerReady
  }

  private post(req: WorkerMessage): Promise<unknown> {
    const id = this.nextId++
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject })
      this.worker!.postMessage({ ...req, id })
    })
  }

  private async call(req: WorkerMessage): Promise<unknown> {
    await this.ensureWorker()
    return this.post(req)
  }

  dispose(): void {
    void this.worker?.terminate()
  }
}
