/**
 * Modo simples do Crafting: dos caminhos simulados, qual sai mais barato por item pronto.
 * O custo por sucesso é o custo médio ÷ a chance de dar certo (o mesmo critério da lista detalhada).
 */
import type { CraftPath, SimResult } from './crafting'

export interface RankedPath {
  path: CraftPath
  result: SimResult
  /** Custo esperado em Exalted para terminar UM item. */
  costPerSuccess: number
  missingPrices: string[]
}

export interface BestPathResult {
  best?: RankedPath
  others: RankedPath[]
  reason?: string
}

export function pickBestPath(entries: Array<{ path: CraftPath; result: SimResult }>): BestPathResult {
  const ranked = entries
    .filter((e) => e.result.successRate > 0)
    .map((e) => ({
      path: e.path,
      result: e.result,
      costPerSuccess: e.result.meanCost / e.result.successRate,
      missingPrices: e.result.missingPrices
    }))
    .sort((a, b) => {
      const diff = a.costPerSuccess - b.costPerSuccess
      return Math.abs(diff) > 1e-9 ? diff : b.result.successRate - a.result.successRate
    })
  if (!ranked.length)
    return {
      others: [],
      reason:
        'Nenhum caminho chegou ao objetivo na simulação. Tente pedir um tier menos exigente ou menos mods obrigatórios.'
    }
  return { best: ranked[0], others: ranked.slice(1) }
}
