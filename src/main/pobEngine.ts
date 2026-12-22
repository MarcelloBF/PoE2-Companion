/**
 * Controla o processo do Path of Building 2 headless (Fase 2b).
 *
 * - Só inicia quando algo precisa dele (o PoB leva ~2 s para abrir).
 * - Se a pasta mudar nas configurações, reinicia.
 * - Se o processo morrer, a próxima chamada inicia de novo.
 * - Se o PoB não estiver configurado, o resto do app segue com estimativas.
 */
import { join } from 'node:path'
import { utilityProcess, type UtilityProcess } from 'electron'
import { ensureHeadlessFiles } from '../pob/headless'
import { checkPobFolder, detectPobFolder } from '../pob/locate'
import type { WorkerRequest, WorkerResponse } from '../pob/worker'
import type { PobCalcResult, PobStatus, PobSwapResult } from '../shared/pob'

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never

const INIT_TIMEOUT_MS = 60_000
const CALL_TIMEOUT_MS = 30_000

export class PobEngine {
  private proc?: UtilityProcess
  private procFolder?: string
  private starting?: Promise<void>
  private nextId = 1
  private readonly pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>()
  private lastError?: string
  private ready = false

  constructor(
    private readonly opts: {
      /** Pasta configurada (vazio = detectar). */
      getConfiguredFolder: () => string
      workerPath: string
      headlessCacheDir: string
      fetchText: (url: string) => Promise<string>
    }
  ) {}

  /** Pasta efetiva: a configurada ou a detectada automaticamente. */
  folder(): string | undefined {
    return this.opts.getConfiguredFolder() || detectPobFolder()
  }

  status(): PobStatus {
    const folder = this.folder()
    if (!folder) return { state: 'not-configured' }
    const check = checkPobFolder(folder)
    if (!check.ok) return { state: 'invalid', folder, error: check.error }
    if (this.lastError && this.procFolder === folder) {
      return { state: 'error', folder, version: check.version, error: this.lastError }
    }
    if (this.proc && this.procFolder === folder) {
      return { state: this.ready ? 'ready' : 'starting', folder, version: check.version }
    }
    return { state: 'stopped', folder, version: check.version }
  }

  isAvailable(): boolean {
    const s = this.status()
    return s.state === 'ready' || s.state === 'stopped' || s.state === 'starting'
  }

  async calc(xml: string): Promise<PobCalcResult> {
    return (await this.request({ type: 'load', xml })) as PobCalcResult
  }

  async swap(xml: string, slot: string, itemText: string): Promise<PobSwapResult> {
    const r = (await this.request({ type: 'swap', xml, slot, itemText })) as Omit<PobSwapResult, 'slot'>
    return { ...r, slot }
  }

  /** Inicia (ou reinicia) e devolve o status, para o botão "Testar" das configurações. */
  async test(): Promise<PobStatus> {
    this.stop()
    try {
      await this.ensureStarted()
    } catch {
      /* o erro fica em lastError e aparece no status */
    }
    return this.status()
  }

  stop(): void {
    this.proc?.kill()
    this.proc = undefined
    this.procFolder = undefined
    this.ready = false
    this.lastError = undefined
    this.starting = undefined
    for (const p of this.pending.values()) p.reject(new Error('O Path of Building foi encerrado.'))
    this.pending.clear()
  }

  private async request(req: DistributiveOmit<WorkerRequest, 'id'>): Promise<unknown> {
    await this.ensureStarted()
    return this.send(req, CALL_TIMEOUT_MS)
  }

  private async ensureStarted(): Promise<void> {
    const folder = this.folder()
    if (!folder) throw new Error('Configure a pasta do Path of Building 2 nas Configurações.')
    if (this.proc && this.procFolder !== folder) this.stop()
    if (this.ready && this.proc) return
    this.starting ??= this.start(folder).catch((err: unknown) => {
      this.lastError = err instanceof Error ? err.message : String(err)
      this.proc?.kill()
      this.proc = undefined
      this.ready = false
      this.starting = undefined
      throw err
    })
    return this.starting
  }

  private async start(folder: string): Promise<void> {
    const check = checkPobFolder(folder)
    if (!check.ok) throw new Error(check.error)
    this.lastError = undefined
    const sources = await ensureHeadlessFiles(check.version, this.opts.headlessCacheDir, this.opts.fetchText)

    const proc = utilityProcess.fork(this.opts.workerPath, [], {
      cwd: folder,
      serviceName: 'Path of Building (PoE2 Companion)',
      stdio: 'ignore'
    })
    this.proc = proc
    this.procFolder = folder
    proc.on('message', (msg: WorkerResponse) => {
      const p = this.pending.get(msg.id)
      if (!p) return
      this.pending.delete(msg.id)
      if (msg.ok) p.resolve(msg.result)
      else p.reject(new Error(msg.error))
    })
    proc.on('exit', (code) => {
      if (this.proc !== proc) return
      this.proc = undefined
      this.ready = false
      this.starting = undefined
      if (code !== 0) this.lastError = `O processo do Path of Building fechou (código ${code}).`
      for (const p of this.pending.values())
        p.reject(new Error(this.lastError ?? 'O Path of Building fechou.'))
      this.pending.clear()
    })

    await this.send({ type: 'init', pobDir: folder, sources }, INIT_TIMEOUT_MS)
    this.ready = true
  }

  private send(req: DistributiveOmit<WorkerRequest, 'id'>, timeoutMs: number): Promise<unknown> {
    const proc = this.proc
    if (!proc) return Promise.reject(new Error('O Path of Building não está rodando.'))
    const id = this.nextId++
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new Error('O Path of Building demorou demais para responder.'))
      }, timeoutMs)
      this.pending.set(id, {
        resolve: (v) => (clearTimeout(timer), resolve(v)),
        reject: (e) => (clearTimeout(timer), reject(e))
      })
      proc.postMessage({ ...req, id } as WorkerRequest)
    })
  }
}

/** Caminho do worker compilado (out/main/pobWorker.js), ao lado do index.js do main. */
export function pobWorkerPath(mainDir: string): string {
  return join(mainDir, 'pobWorker.js')
}
