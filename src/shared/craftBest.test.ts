import { describe, expect, it } from 'vitest'
import { pickBestPath } from './craftBest'
import type { CraftPath, SimResult } from './crafting'

const path = (id: string): CraftPath => ({ id, kind: 'slam', title: id, fromScratch: true, checklist: [] })
const sim = (successRate: number, meanCost: number, missingPrices: string[] = []): SimResult => ({
  runs: 10000,
  successRate,
  successPerBase: successRate,
  meanCost,
  medianCost: meanCost,
  p90Cost: meanCost * 2,
  usage: {},
  meanBases: 1,
  histogram: [],
  missingPrices,
  restartReasons: {}
})

describe('melhor caminho de craft (modo simples)', () => {
  it('escolhe o menor custo por item pronto (custo ÷ chance de dar certo)', () => {
    const r = pickBestPath([
      { path: path('a'), result: sim(0.5, 100) }, // 200 por sucesso
      { path: path('b'), result: sim(1, 150) }, // 150
      { path: path('c'), result: sim(0.1, 10) } // 100
    ])
    expect(r.best?.path.id).toBe('c')
    expect(r.best?.costPerSuccess).toBeCloseTo(100)
    expect(r.others.map((o) => o.path.id)).toEqual(['b', 'a'])
  })

  it('no empate prefere o mais garantido', () => {
    const r = pickBestPath([
      { path: path('a'), result: sim(0.5, 50) },
      { path: path('b'), result: sim(1, 100) }
    ])
    expect(r.best?.path.id).toBe('b')
  })

  it('ignora caminhos que nunca dão certo e explica quando nenhum serve', () => {
    const r = pickBestPath([{ path: path('a'), result: sim(0, 10) }])
    expect(r.best).toBeUndefined()
    expect(r.reason).toMatch(/Nenhum caminho/)
  })

  it('avisa quando falta preço de alguma currency', () => {
    const r = pickBestPath([{ path: path('a'), result: sim(1, 10, ['Perfect Exalted Orb']) }])
    expect(r.best?.missingPrices).toEqual(['Perfect Exalted Orb'])
  })
})
