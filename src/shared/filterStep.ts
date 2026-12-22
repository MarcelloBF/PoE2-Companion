/** Passo dos botões − e + de um filtro: ~5% do valor, no mínimo 1 (0,1 em valores quebrados). */
export function filterStep(value: number): number {
  if (!Number.isInteger(value) && value < 10) return 0.1
  return Math.max(1, Math.round(value * 0.05))
}

/** Novo mínimo depois de um clique em − ou +. Nunca fica negativo. */
export function stepMin(min: number, value: number, dir: 1 | -1): number {
  return Math.max(0, Math.round((min + dir * filterStep(value)) * 100) / 100)
}
