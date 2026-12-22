import { describe, expect, it } from 'vitest'
import { normalizeStatText, stripMarkup, toTemplate } from './modText'

describe('stripMarkup', () => {
  it('remove os links [Chave|Texto] da GGG', () => {
    expect(stripMarkup('+9% to all [ElementalDamage|Elemental] [Resistances]')).toBe(
      '+9% to all Elemental Resistances'
    )
  })
})

describe('toTemplate', () => {
  it('troca números por # e tira o sinal +', () => {
    expect(toTemplate('+38 to maximum Life')).toMatchObject({ template: '# to maximum Life', values: [38] })
  })

  it('mantém o sinal negativo no valor', () => {
    expect(toTemplate('-10% to Chaos Resistance')).toMatchObject({
      template: '#% to Chaos Resistance',
      values: [-10]
    })
  })

  it('lida com dois números e decimais', () => {
    expect(toTemplate('Adds 3 to 7.5 Physical Damage')).toMatchObject({
      template: 'Adds # to # Physical Damage',
      values: [3, 7.5]
    })
  })

  it('associa cada faixa ao número certo, mesmo com número sem faixa no meio', () => {
    const r = toTemplate('Adds 3(2-4) to 7(6-8) Fire Damage for 8 seconds')
    expect(r.template).toBe('Adds # to # Fire Damage for # seconds')
    expect(r.values).toEqual([3, 7, 8])
    expect(r.ranges).toEqual([{ min: 2, max: 4 }, { min: 6, max: 8 }, null])
    expect(r.text).toBe('Adds 3 to 7 Fire Damage for 8 seconds')
  })
})

describe('normalizeStatText', () => {
  it('deixa o texto do trade no mesmo formato dos templates', () => {
    expect(normalizeStatText('+#% total to Fire Resistance')).toBe('#% total to Fire Resistance')
    expect(normalizeStatText('# to maximum Life')).toBe('# to maximum Life')
  })
})
