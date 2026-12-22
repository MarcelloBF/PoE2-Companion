import { describe, expect, it } from 'vitest'
import exchangeFixture from '../services/fixtures/ninja-exchange-currency.json'
import type { ExchangeOverview } from '../services/poeNinja'
import { buildMarketRates, mostTraded } from './market'

const currency = exchangeFixture as ExchangeOverview

describe('cotações (dados reais do poe.ninja)', () => {
  const rates = buildMarketRates(currency)

  it('mostra Divine primeiro, com quantos Exalted vale', () => {
    expect(rates[0]!.id).toBe('divine')
    expect(rates[0]!.divine).toBe(1)
    expect(rates[0]!.exalted).toBeGreaterThan(50)
    expect(rates[0]!.image).toMatch(/^https:\/\//)
  })

  it('cada currency tem valor em Exalted, em Divine e quantas compram 1 Divine', () => {
    const chaos = rates.find((r) => r.id === 'chaos')!
    expect(chaos.divine).toBeGreaterThan(0)
    expect(chaos.perDivine).toBeCloseTo(1 / chaos.divine)
    expect(chaos.exalted).toBeCloseTo(chaos.divine * rates[0]!.exalted)
    expect(rates.find((r) => r.id === 'exalted')!.exalted).toBeCloseTo(1)
  })
})

describe('mais negociados', () => {
  const list = mostTraded([{ type: 'Currency', overview: currency }], 5)

  it('ordena pelo volume e não repete o Divine (é a moeda de referência)', () => {
    expect(list.map((i) => i.id)).not.toContain('divine')
    const vols = list.map((i) => i.volumeDivine)
    expect([...vols].sort((a, b) => b - a)).toEqual(vols)
    expect(list[0]!.id).toBe('chaos')
  })

  it('traz nome, imagem, categoria em português e preço em Exalted', () => {
    const chaos = list[0]!
    expect(chaos.name).toBe('Chaos Orb')
    expect(chaos.image).toMatch(/\.webp$/)
    expect(chaos.categoryLabel).toBe('Currency')
    expect(chaos.exalted).toBeGreaterThan(0)
  })

  it('respeita o limite e ignora itens sem volume', () => {
    expect(list).toHaveLength(5)
    const noVol: ExchangeOverview = {
      ...currency,
      lines: currency.lines.map((l) => ({ ...l, volumePrimaryValue: 0 }))
    }
    expect(mostTraded([{ type: 'Currency', overview: noVol }], 5)).toEqual([])
  })
})
