/**
 * Tradutor/explicador de mods para português.
 *
 * Usa o dicionário local `mods-ptbr.json`, indexado pelo mesmo template que o
 * parser gera ("#% to Fire Resistance"). Mods que não estão no dicionário
 * aparecem em inglês com a marcação "sem tradução", como pede a especificação.
 *
 * É código puro (sem Electron), então a interface pode usá-lo direto.
 */
import type { ItemMod, ItemRarity } from '../parser/types'
import dictionaryJson from './mods-ptbr.json'

export interface ModDictionaryEntry {
  text: string
  explain: string
}

export interface ModDictionary {
  version: number
  mods: Record<string, ModDictionaryEntry>
  itemClasses: Record<string, string>
  rarities: Record<string, string>
}

export interface TranslatedMod {
  original: string
  text: string
  explanation?: string
  translated: boolean
}

const defaultDictionary = dictionaryJson as ModDictionary

/** Formata número no padrão brasileiro (vírgula decimal), sem casas desnecessárias. */
function formatNumber(n: number): string {
  return n.toLocaleString('pt-BR', { maximumFractionDigits: 2 })
}

/**
 * Preenche os "#" do texto traduzido com os valores do mod, na ordem.
 * "+#" mostra o sinal ("+12" ou "-5"); "#" sozinho mostra o valor como está.
 */
export function fillTemplate(template: string, values: number[]): string {
  let i = 0
  return template.replace(/(\+?)#/g, (_m, plus: string) => {
    const v = values[i++]
    if (v === undefined) return '#'
    if (plus) return v < 0 ? formatNumber(v) : `+${formatNumber(v)}`
    return formatNumber(v)
  })
}

export class Translator {
  constructor(private readonly dict: ModDictionary = defaultDictionary) {}

  translateMod(mod: Pick<ItemMod, 'text' | 'template' | 'values'>): TranslatedMod {
    const entry = this.dict.mods[mod.template]
    if (!entry) return { original: mod.text, text: mod.text, translated: false }
    return {
      original: mod.text,
      text: fillTemplate(entry.text, mod.values),
      explanation: entry.explain,
      translated: true
    }
  }

  /** Tradução de um template sem valores ("# to maximum Life" -> "+# de vida máxima"). */
  translateTemplate(template: string): string | undefined {
    return this.dict.mods[template]?.text
  }

  itemClass(itemClass: string): string {
    return this.dict.itemClasses[itemClass] ?? itemClass
  }

  rarity(rarity: ItemRarity): string {
    return this.dict.rarities[rarity] ?? rarity
  }

  /** Quantos mods o dicionário conhece (mostrado nas configurações). */
  get size(): number {
    return Object.keys(this.dict.mods).length
  }
}
