import { describe, expect, it } from 'vitest'
import { filterStep, stepMin } from './filterStep'

describe('filterStep', () => {
  it('valores pequenos andam de 1 em 1; grandes, ~5%', () => {
    expect(filterStep(12)).toBe(1)
    expect(filterStep(89)).toBe(4)
    expect(filterStep(612)).toBe(31)
    expect(filterStep(1.5)).toBe(0.1)
  })

  it('não passa de zero para baixo nem acumula erro de arredondamento', () => {
    expect(stepMin(1, 12, -1)).toBe(0)
    expect(stepMin(0, 12, -1)).toBe(0)
    expect(stepMin(0.2, 1.5, 1)).toBe(0.3)
  })
})
