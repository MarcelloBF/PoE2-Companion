/**
 * Formatação de valores em currency para exibição (pt-BR).
 * Função pura: usada tanto pela interface quanto pelo processo principal.
 */

export type CurrencyUnit = 'exalted' | 'divine' | 'chaos'

const UNIT_LABEL: Record<CurrencyUnit, string> = {
  exalted: 'Exalted',
  divine: 'Divine',
  chaos: 'Chaos'
}

/**
 * Formata um valor com casas decimais adequadas ao tamanho:
 * valores pequenos ganham mais casas (0,05 Divine), grandes ficam inteiros.
 *
 * @example formatCurrency(1.5, 'divine') // "1,5 Divine"
 */
export function formatCurrency(amount: number, unit: CurrencyUnit): string {
  if (!Number.isFinite(amount)) return `? ${UNIT_LABEL[unit]}`

  const abs = Math.abs(amount)
  // Valores menores que 1 usam 2 algarismos significativos (0,0028 Divine em vez de "0 Divine").
  const formatted =
    abs > 0 && abs < 1
      ? amount.toLocaleString('pt-BR', { maximumSignificantDigits: 2 })
      : amount.toLocaleString('pt-BR', {
          minimumFractionDigits: 0,
          maximumFractionDigits: abs >= 100 ? 0 : 1
        })
  return `${formatted} ${UNIT_LABEL[unit]}`
}
