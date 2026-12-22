/**
 * Processo separado (Electron utilityProcess) que mantém o Path of Building 2 aberto.
 *
 * Por que separado: o PoB precisa que o diretório atual seja a pasta dele, faz
 * cálculos que travariam a interface, e se der pau não derruba o app.
 *
 * Protocolo: o main manda { id, type, ... } e recebe { id, ok, result | error }.
 */
import { PobRuntime } from './runtime'
import type { HeadlessSources } from './headless'

export type WorkerRequest =
  | { id: number; type: 'init'; pobDir: string; sources: HeadlessSources }
  | { id: number; type: 'load'; xml: string }
  | { id: number; type: 'swap'; xml: string; slot: string; itemText: string }

export type WorkerResponse =
  { id: number; ok: true; result: unknown } | { id: number; ok: false; error: string }

interface ParentPort {
  on(event: 'message', listener: (e: { data: WorkerRequest }) => void): void
  postMessage(message: WorkerResponse): void
}

const port = (process as unknown as { parentPort: ParentPort }).parentPort

let runtime: PobRuntime | undefined
let loadedXml: string | undefined

function ensureLoaded(xml: string) {
  if (!runtime) throw new Error('O Path of Building ainda não foi iniciado.')
  if (loadedXml === xml) return undefined
  const result = runtime.loadBuild(xml)
  loadedXml = xml
  return result
}

function handle(req: WorkerRequest): unknown {
  switch (req.type) {
    case 'init':
      runtime = new PobRuntime(req.pobDir, req.sources)
      loadedXml = undefined
      return { ok: true }
    case 'load': {
      if (!runtime) throw new Error('O Path of Building ainda não foi iniciado.')
      const result = runtime.loadBuild(req.xml)
      loadedXml = req.xml
      return result
    }
    case 'swap':
      ensureLoaded(req.xml)
      return runtime!.swapItem(req.slot, req.itemText)
  }
}

port.on('message', ({ data }) => {
  try {
    const t0 = Date.now()
    const result = handle(data)
    port.postMessage({ id: data.id, ok: true, result: { ...(result as object), ms: Date.now() - t0 } })
  } catch (err) {
    port.postMessage({ id: data.id, ok: false, error: err instanceof Error ? err.message : String(err) })
  }
})
