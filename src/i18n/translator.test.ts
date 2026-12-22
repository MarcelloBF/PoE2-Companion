import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseItem } from '../parser/itemParser'
import { toTemplate } from '../parser/modText'
import dictionary from './mods-ptbr.json'
import { fillTemplate, Translator } from './translator'

const t = new Translator()
const mod = (line: string) => toTemplate(line)

describe('fillTemplate', () => {
  it('mostra o sinal quando o texto tem +#', () => {
    expect(fillTemplate('+# de Vida máxima', [38])).toBe('+38 de Vida máxima')
    expect(fillTemplate('+#% de Resistência a Caos', [-10])).toBe('-10% de Resistência a Caos')
  })

  it('usa vírgula decimal', () => {
    expect(fillTemplate('Habilidades têm # segundos', [-1.5])).toBe('Habilidades têm -1,5 segundos')
  })

  it('preenche vários valores na ordem', () => {
    expect(fillTemplate('Adiciona # a # de Dano de Fogo', [3, 7])).toBe('Adiciona 3 a 7 de Dano de Fogo')
  })
})

describe('Translator', () => {
  it('traduz e explica mods conhecidos', () => {
    const r = t.translateMod(mod('+33% to Fire Resistance'))
    expect(r).toMatchObject({ text: '+33% de Resistência a Fogo', translated: true })
    expect(r.explanation).toMatch(/75%/)
  })

  it('mods desconhecidos ficam em inglês, marcados como sem tradução', () => {
    const r = t.translateMod(mod('Your Critical Hits summon a tiny dragon'))
    expect(r).toEqual({
      original: 'Your Critical Hits summon a tiny dragon',
      text: 'Your Critical Hits summon a tiny dragon',
      translated: false
    })
  })

  it('traduz todos os mods do anel de exemplo', () => {
    const ring = parseItem(
      readFileSync(join(__dirname, '..', 'parser', 'fixtures', 'provisional-rare-ring.txt'), 'utf8')
    )
    const all = [...ring.implicits, ...ring.explicits].map((m) => t.translateMod(m))
    expect(all.every((m) => m.translated)).toBe(true)
  })

  it('traduz classe e raridade', () => {
    expect(t.itemClass('Body Armours')).toBe('Armadura de Corpo')
    expect(t.rarity('Unique')).toBe('Único')
  })
})

describe('dicionário mods-ptbr.json', () => {
  const entries = Object.entries(dictionary.mods)

  it('tem pelo menos 60 mods', () => {
    expect(entries.length).toBeGreaterThanOrEqual(60)
  })

  it('cada tradução tem a mesma quantidade de # que a chave em inglês', () => {
    for (const [key, value] of entries) {
      const count = (s: string) => (s.match(/#/g) ?? []).length
      expect(count(value.text), key).toBe(count(key))
    }
  })

  it('as chaves estão no formato que o parser gera (sem +, sem números)', () => {
    for (const [key] of entries) {
      expect(key, key).not.toMatch(/\d|\+#/)
    }
  })
})
