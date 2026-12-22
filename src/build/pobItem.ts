/**
 * Lê o texto de um item no formato interno do Path of Building.
 *
 * É parecido com o texto do jogo, mas sem os separadores "--------" e com
 * marcadores entre chaves antes de cada mod (conferido em Item.lua:BuildRaw do PoB2):
 *
 *   Rarity: RARE
 *   Doom Coil
 *   Sapphire Ring
 *   Item Level: 81
 *   Quality: 20
 *   Sockets: S S
 *   Rune: Glacial Rune
 *   LevelReq: 60
 *   Implicits: 1
 *   {range:0.5}+(20-30)% to Cold Resistance        <- implicit (contado pelo "Implicits: N")
 *   {prefix}{range:0.8}+(60-69) to maximum Life     <- explicits
 *   {suffix}{tags:resistance}+35% to Fire Resistance
 *   Corrupted
 *
 * "{range:x}" diz onde o valor está dentro da faixa: valor = min + (max-min) * x.
 * Linhas com "{variant:1,2}" só valem se a variante selecionada estiver na lista.
 */
import { toTemplate } from '../parser/modText'
import type { ItemMod, ItemRarity, ModKind, ParsedItem } from '../parser/types'

const RARITY: Record<string, ItemRarity> = {
  NORMAL: 'Normal',
  MAGIC: 'Magic',
  RARE: 'Rare',
  UNIQUE: 'Unique',
  RELIC: 'Unique'
}

/** Linhas de cabeçalho "Chave: valor" que não são mods. */
const HEADER_KEYS = new Set([
  'Base Type Id',
  'Charm Slots',
  'Spirit',
  'Armour',
  'Evasion',
  'Energy Shield',
  'Runic Ward',
  'Unique ID',
  'League',
  'Unreleased',
  'Crafted',
  'Prefix',
  'Suffix',
  'Catalyst',
  'CatalystQuality',
  'Talisman Tier',
  'Item Level',
  'Quality',
  'Sockets',
  'Rune',
  'LevelReq',
  'Radius',
  'Limited to',
  'Version',
  'Selected Version',
  'Base Variant',
  'Selected Base Variant',
  'Variant',
  'Selected Variant',
  'Selected Variant Group',
  'Has Alt Variant',
  'Selected Alt Variant',
  'Allow Duplicate Variants',
  'Implicits'
])

const FLAG_LINES = new Set(['Corrupted', 'Mirrored', 'Sanctified', 'Twice Corrupted', 'Split'])

/** Aplica {range:x} sobre as faixas "(min-max)" da linha, devolvendo o texto com os valores. */
export function applyRanges(line: string, range: number | undefined): string {
  return line.replace(/\((-?\d+(?:\.\d+)?)-(-?\d+(?:\.\d+)?)\)/g, (_m, a: string, b: string) => {
    const min = Number(a)
    const max = Number(b)
    const r = range ?? 0.5 // sem {range}, o PoB usa o meio da faixa
    const value = min + (max - min) * r
    const decimals = a.includes('.') || b.includes('.')
    return decimals ? String(Math.round(value * 100) / 100) : String(Math.round(value))
  })
}

interface ModMarkers {
  kind: ModKind
  affix?: 'prefix' | 'suffix'
  range?: number
  variants?: number[]
  tags?: string[]
}

function readMarkers(line: string): { markers: ModMarkers; text: string } {
  const markers: ModMarkers = { kind: 'explicit' }
  let text = line
  for (;;) {
    const m = /^\{([^}]*)\}/.exec(text)
    if (!m) break
    const [key, value] = m[1]!.split(':', 2) as [string, string | undefined]
    switch (key) {
      case 'range':
        markers.range = Number(value)
        break
      case 'prefix':
      case 'suffix':
        markers.affix = key
        break
      case 'rune':
        markers.kind = 'rune'
        break
      case 'enchant':
        markers.kind = 'enchant'
        break
      case 'crafted':
        markers.kind = 'crafted'
        break
      case 'fractured':
        markers.kind = 'fractured'
        break
      case 'desecrated':
        markers.kind = 'desecrated'
        break
      case 'variant':
        markers.variants = (value ?? '').split(',').map(Number)
        break
      case 'tags':
        markers.tags = (value ?? '').split(',').filter(Boolean)
        break
      default:
        break // {custom}, {unscalable}, {corruptedRange:..}, {group:..} etc. não mudam o valor exibido
    }
    text = text.slice(m[0].length)
  }
  return { markers, text }
}

export function parsePobItem(raw: string): ParsedItem {
  const lines = raw
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)

  const rarityLine = lines.findIndex((l) => l.startsWith('Rarity:'))
  const rarity = RARITY[(lines[rarityLine]?.slice(7).trim() ?? '').toUpperCase()] ?? 'Unknown'
  let i = rarityLine + 1

  // Nome: raros/únicos têm duas linhas (título + base); normais/mágicos, uma.
  const hasTitle = rarity === 'Rare' || rarity === 'Unique'
  const name = hasTitle ? lines[i++] : undefined
  const typeLine = lines[i++] ?? ''

  const item: ParsedItem = {
    itemClass: '',
    rarity,
    name,
    typeLine,
    baseType: typeLine,
    requirements: {},
    properties: {},
    grantedSkills: [],
    implicits: [],
    explicits: [],
    runeMods: [],
    enchants: [],
    corrupted: false,
    unidentified: false,
    mirrored: false,
    isAdvanced: false
  }

  let implicitCount = 0
  let selectedVariant: number | undefined
  const modLines: string[] = []
  let implicitsStarted = false

  for (; i < lines.length; i++) {
    const line = lines[i]!
    if (FLAG_LINES.has(line)) {
      if (line.includes('Corrupted')) item.corrupted = true
      if (line === 'Mirrored') item.mirrored = true
      continue
    }
    const header = /^([A-Za-z][A-Za-z ]*?):\s*(.*)$/.exec(line)
    if (header && !line.startsWith('{') && HEADER_KEYS.has(header[1]!)) {
      const key = header[1]!
      const value = header[2] ?? ''
      if (key === 'Implicits') {
        implicitCount = Number(value) || 0
        implicitsStarted = true
      } else if (key === 'Item Level') item.itemLevel = Number(value)
      else if (key === 'Quality') item.quality = Number(value)
      else if (key === 'LevelReq') item.requirements.level = Number(value)
      else if (key === 'Sockets') item.sockets = value.split(/[\s-]+/).filter(Boolean).length
      else if (key === 'Selected Variant') selectedVariant = Number(value)
      else if (key === 'Rune') {
        const prev = item.properties['Runes']
        item.properties['Runes'] = prev ? `${prev}, ${value}` : value
      } else item.properties[key] = value
      continue
    }
    if (implicitsStarted || line.startsWith('{') || /\d|%/.test(line)) modLines.push(line)
  }

  modLines.forEach((line, index) => {
    const { markers, text } = readMarkers(line)
    if (markers.variants && selectedVariant !== undefined && !markers.variants.includes(selectedVariant))
      return
    const withValues = applyRanges(text, markers.range)
    const { text: clean, template, values } = toTemplate(withValues)
    const kind: ModKind =
      markers.kind !== 'explicit' ? markers.kind : index < implicitCount ? 'implicit' : 'explicit'
    const mod: ItemMod = { text: clean, template, values, kind }
    if (markers.affix) mod.affix = markers.affix
    if (markers.tags) mod.tags = markers.tags
    if (kind === 'implicit') item.implicits.push(mod)
    else if (kind === 'rune') item.runeMods.push(mod)
    else if (kind === 'enchant') item.enchants.push(mod)
    else item.explicits.push(mod)
  })

  return item
}
