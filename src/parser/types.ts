/**
 * Tipos do item já interpretado (saída do parser).
 * Toda a aplicação usa este formato, nunca o texto bruto do clipboard.
 */

export type ItemRarity = 'Normal' | 'Magic' | 'Rare' | 'Unique' | 'Currency' | 'Gem' | 'Unknown'

/** De onde vem o mod. Corresponde aos marcadores "(implicit)", "(rune)" etc. do texto copiado. */
export type ModKind = 'implicit' | 'explicit' | 'rune' | 'enchant' | 'crafted' | 'fractured' | 'desecrated'

export interface ItemMod {
  /** Linha como aparece no jogo, sem marcadores e sem as faixas do modo avançado. */
  text: string
  /**
   * Texto com os números trocados por "#", no mesmo estilo da lista de stats do
   * trade e do dicionário de tradução. Ex.: "+38 to maximum Life" -> "# to maximum Life".
   */
  template: string
  /** Números da linha, na ordem em que aparecem (com sinal). */
  values: number[]
  kind: ModKind
  /** Só disponível na cópia avançada (Ctrl+Alt+C). */
  affix?: 'prefix' | 'suffix'
  tier?: number
  /** Nome do mod ("Robust", "of the Volcano"), só na cópia avançada. */
  modName?: string
  /** Faixa de cada valor (min-max), só na cópia avançada. */
  ranges?: Array<{ min: number; max: number } | null>
  /** Tags do mod (ex.: "Life", "Fire", "Resistance"), só na cópia avançada. */
  tags?: string[]
}

export interface ItemRequirements {
  level?: number
  str?: number
  dex?: number
  int?: number
}

export interface ParsedItem {
  itemClass: string
  rarity: ItemRarity
  /** Nome próprio de raros e únicos ("Doom Loop"). */
  name?: string
  /**
   * Linha de tipo como aparece no jogo. Para mágicos inclui prefixo/sufixo
   * ("Hale Ruby Ring of the Volcano"); para os demais é igual à base.
   */
  typeLine: string
  /** Base do item ("Ruby Ring"). Para mágicos pode ser preenchida depois por `resolveMagicBase`. */
  baseType: string
  itemLevel?: number
  quality?: number
  requirements: ItemRequirements
  /** Propriedades "Chave: valor" que não têm campo próprio (Armour, Evasion Rating, Waystone Tier...). */
  properties: Record<string, string>
  /** Número de soquetes de runa ("Sockets: S S" -> 2). */
  sockets?: number
  stackSize?: { current: number; max: number }
  gemLevel?: number
  waystoneTier?: number
  grantedSkills: string[]
  implicits: ItemMod[]
  explicits: ItemMod[]
  /** Mods vindos de runas/soul cores e enchants. */
  runeMods: ItemMod[]
  enchants: ItemMod[]
  corrupted: boolean
  unidentified: boolean
  mirrored: boolean
  /** Texto de lore/descrição (únicos, currency, gemas). */
  flavourText?: string
  /** Nota de preço do vendedor ("~price 1 divine"). */
  note?: string
  /** true quando o texto veio da cópia avançada (Ctrl+Alt+C). */
  isAdvanced: boolean
}

export class ItemParseError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ItemParseError'
  }
}
