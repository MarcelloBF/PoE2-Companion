import { describe, expect, it } from 'vitest'
import { formatCurrency } from './format'

describe('formatCurrency', () => {
  it('usa vírgula decimal e o nome da currency', () => {
    expect(formatCurrency(1.5, 'divine')).toBe('1,5 Divine')
  })

  it('mostra 2 algarismos significativos para valores menores que 1 (nunca "0")', () => {
    expect(formatCurrency(0.054, 'divine')).toBe('0,054 Divine')
    expect(formatCurrency(0.002787, 'divine')).toBe('0,0028 Divine')
  })

  it('arredonda para inteiro a partir de 100', () => {
    expect(formatCurrency(1234.6, 'exalted')).toBe('1.235 Exalted')
  })

  it('não quebra com valores inválidos', () => {
    expect(formatCurrency(Number.NaN, 'chaos')).toBe('? Chaos')
  })
})
