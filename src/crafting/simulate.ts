/**
 * Monte Carlo: joga o caminho do começo ao fim muitas vezes (com semente) e mede
 * sucesso, custo médio, mediana, P90 e um histograma. Roda num worker para não
 * travar a tela (simulator.worker.ts). Os pesos são estimativa (regra 8).
 */
import type { CraftItem, CraftTarget, CurrencyRulesFile, SimResult } from '../shared/crafting'

export type { SimResult } from '../shared/crafting'
import { applyAction, resolveAction } from './craftOps'
import type { CraftData } from './modPool'
import { nextStep, type CraftPath } from './pathPlanner'
import { mulberry32 } from './random'

export interface SimOptions {
  runs: number
  seed: number
  /** Preço de cada currency em Exalted (poe.ninja). Sem preço conta como 0 e aparece em missingPrices. */
  prices: Record<string, number>
  /** Preço da base normal em Exalted (conta cada base nova consumida). */
  basePriceExalted?: number
  /** Desiste depois de tantas bases (por execução). */
  maxBases?: number
  /** Limite de passos por execução (segurança). */
  maxSteps?: number
}

interface Attempt {
  ok: boolean
  cost: number
  usage: Record<string, number>
  restart?: string
}

/** Uma base, do começo até dar certo ou precisar trocar de base. */
function attempt(
  data: CraftData,
  rules: CurrencyRulesFile,
  start: CraftItem,
  targets: CraftTarget[],
  path: CraftPath,
  rng: () => number,
  price: (name: string) => number,
  maxSteps: number
): Attempt {
  let cur = start
  let cost = 0
  let chaosUsed = 0
  const usage: Record<string, number> = {}
  for (let step = 0; step < maxSteps; step++) {
    const next = nextStep(data, rules, path, cur, targets, chaosUsed)
    if ('done' in next) return { ok: true, cost, usage }
    if ('restart' in next) return { ok: false, cost, usage, restart: next.restart }
    const resolved = resolveAction(data, rules, cur, next.action)
    if (!resolved.ok) return { ok: false, cost, usage, restart: resolved.reason }
    for (const name of [next.action.currency, ...(next.action.omens ?? [])]) {
      cost += price(name)
      usage[name] = (usage[name] ?? 0) + 1
    }
    if (next.action.currency === 'Chaos Orb') chaosUsed++
    cur = applyAction(data, rules, cur, resolved.action, rng)
  }
  return { ok: false, cost, usage, restart: 'passos demais' }
}

/**
 * Cada base nova é independente das outras. Então simulamos `runs` tentativas de uma base
 * e montamos cada execução sorteando tentativas até dar certo (ou até maxBases): mesmo
 * resultado estatístico de jogar tudo, muito mais rápido quando o craft precisa de muitas bases.
 */
export function simulatePath(
  data: CraftData,
  rules: CurrencyRulesFile,
  item: CraftItem,
  targets: CraftTarget[],
  path: CraftPath,
  opts: SimOptions
): SimResult {
  const rng = mulberry32(opts.seed)
  const maxBases = path.fromScratch ? (opts.maxBases ?? 50) : 1
  const maxSteps = opts.maxSteps ?? 2000
  const basePrice = path.fromScratch ? (opts.basePriceExalted ?? 0) : 0
  const start: CraftItem = path.fromScratch ? { ...item, rarity: 'normal', mods: [] } : item
  const missing = new Set<string>()
  const price = (name: string): number => {
    const p = opts.prices[name]
    if (p === undefined) {
      missing.add(name)
      return 0
    }
    return p
  }

  const attempts: Attempt[] = []
  for (let i = 0; i < opts.runs; i++)
    attempts.push(attempt(data, rules, start, targets, path, rng, price, maxSteps))
  const okAttempts = attempts.filter((x) => x.ok)
  const failAttempts = attempts.filter((x) => !x.ok)
  const pBase = okAttempts.length / Math.max(1, attempts.length)

  const costs: number[] = []
  const usage: Record<string, number> = {}
  const restarts: Record<string, number> = {}
  for (const x of failAttempts) if (x.restart) restarts[x.restart] = (restarts[x.restart] ?? 0) + 1
  let successes = 0
  let basesTotal = 0
  const add = (x: Attempt) => {
    for (const [k, v] of Object.entries(x.usage)) usage[k] = (usage[k] ?? 0) + v
  }
  for (let run = 0; run < opts.runs; run++) {
    let cost = 0
    let bases = 0
    let ok = false
    while (bases < maxBases) {
      bases++
      cost += basePrice
      // Primeiro decide se esta base dá certo (com a chance medida), depois sorteia uma tentativa daquele tipo.
      const success = okAttempts.length > 0 && rng() < pBase
      const pool = success ? okAttempts : failAttempts
      const x = pool[Math.floor(rng() * pool.length)]
      if (!x) break
      cost += x.cost
      add(x)
      if (x.ok) {
        ok = true
        break
      }
    }
    if (ok) successes++
    basesTotal += bases
    costs.push(cost)
  }

  const sorted = [...costs].sort((a, b) => a - b)
  const q = (f: number) => sorted[Math.min(sorted.length - 1, Math.floor(f * sorted.length))] ?? 0
  for (const k of Object.keys(usage)) usage[k] = usage[k]! / opts.runs
  return {
    runs: opts.runs,
    successRate: successes / opts.runs,
    successPerBase: pBase,
    meanCost: costs.reduce((s, c) => s + c, 0) / Math.max(1, opts.runs),
    medianCost: q(0.5),
    p90Cost: q(0.9),
    usage,
    meanBases: basesTotal / Math.max(1, opts.runs),
    histogram: histogram(sorted, 12),
    missingPrices: [...missing].sort(),
    restartReasons: restarts
  }
}

function histogram(sorted: number[], bins: number): SimResult['histogram'] {
  if (!sorted.length) return []
  const min = sorted[0]!
  // Corta a cauda no P99 para o gráfico não virar uma barra só.
  const max = Math.max(min, sorted[Math.floor(sorted.length * 0.99)] ?? min)
  const width = max > min ? (max - min) / bins : 1
  const out = Array.from({ length: bins }, (_, i) => ({
    from: min + i * width,
    to: min + (i + 1) * width,
    count: 0
  }))
  for (const c of sorted) {
    const i = Math.min(bins - 1, Math.max(0, Math.floor((c - min) / width)))
    out[i]!.count++
  }
  return out
}
