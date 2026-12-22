/**
 * Worker thread do crafting: roda a simulação Monte Carlo e o recomendador fora da
 * thread principal, para o app não travar. Recebe tudo pela mensagem (dados, regras,
 * item, objetivo) e devolve o resultado.
 */
import { parentPort } from 'node:worker_threads'
import type { BuildProfile } from '../shared/build'
import type {
  CraftItem,
  CraftPath,
  CraftTarget,
  CurrencyRulesFile,
  ModOverrides,
  ModsFile
} from '../shared/crafting'
import { createCraftData, type CraftData } from './modPool'
import { recommendCrafts, type SlotInput } from './recommender'
import { simulatePath } from './simulate'

export type WorkerRequest =
  | {
      id: number
      type: 'simulate'
      item: CraftItem
      targets: CraftTarget[]
      path: CraftPath
      runs: number
      seed: number
      prices: Record<string, number>
      basePriceExalted?: number
    }
  | {
      id: number
      type: 'recommend'
      profile: BuildProfile
      slots: SlotInput[]
      prices: Record<string, number>
      exaltedPerDivine: number
      runs: number
    }
  | { id: number; type: 'data'; file: ModsFile; overrides: ModOverrides; rules: CurrencyRulesFile }

let data: CraftData | undefined
let rules: CurrencyRulesFile | undefined

parentPort?.on('message', (req: WorkerRequest) => {
  try {
    if (req.type === 'data') {
      data = createCraftData(req.file, req.overrides)
      rules = req.rules
      parentPort?.postMessage({ id: req.id, result: true })
      return
    }
    if (!data || !rules) throw new Error('Dados de crafting não carregados no worker.')
    if (req.type === 'simulate') {
      const result = simulatePath(data, rules, req.item, req.targets, req.path, {
        runs: req.runs,
        seed: req.seed,
        prices: req.prices,
        ...(req.basePriceExalted !== undefined ? { basePriceExalted: req.basePriceExalted } : {})
      })
      parentPort?.postMessage({ id: req.id, result })
      return
    }
    const result = recommendCrafts(data, rules, {
      profile: req.profile,
      slots: req.slots,
      prices: req.prices,
      exaltedPerDivine: req.exaltedPerDivine,
      runs: req.runs
    })
    parentPort?.postMessage({ id: req.id, result })
  } catch (err) {
    parentPort?.postMessage({ id: req.id, error: (err as Error).message })
  }
})
