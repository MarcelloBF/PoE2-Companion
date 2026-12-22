import { describe, expect, it } from 'vitest'
import exchange from './fixtures/ninja-exchange-currency.json'
import { buildRates, divineToExalted, toDivine } from './currencyRates'
import type { ExchangeOverview } from './poeNinja'

const rates = buildRates(exchange as ExchangeOverview)

describe('buildRates (dados reais do poe.ninja)', () => {
  it('Divine vale 1 e o Exalted vem da taxa da liga', () => {
    expect(toDivine(rates, 1, 'divine')).toBe(1)
    // fixture: 1 divine = 331,2 exalted
    expect(rates.exaltedPerDivine).toBeCloseTo(331.2, 0)
  })

  it('converte anúncios em qualquer currency conhecida', () => {
    const regal = toDivine(rates, 1, 'regal')
    expect(regal).toBeGreaterThan(0)
    expect(regal).toBeLessThan(1)
    expect(divineToExalted(rates, 2)).toBeCloseTo(662.4, 0)
  })

  it('currency desconhecida devolve undefined (não inventa preço)', () => {
    expect(toDivine(rates, 1, 'moeda-que-nao-existe')).toBeUndefined()
  })

  it('tem os nomes legíveis', () => {
    expect(rates.names.get('exalted')).toBe('Exalted Orb')
  })
})
