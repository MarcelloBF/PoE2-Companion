/**
 * Parser do texto que o Path of Exile 2 copia para o clipboard (Ctrl+C ou Ctrl+Alt+C).
 *
 * Formato geral: blocos separados por uma linha "--------".
 *  - Bloco 0 (cabeçalho): "Item Class: ...", "Rarity: ...", nome e base.
 *  - Blocos de propriedades: linhas "Chave: valor" (Armour, Requires, Item Level...).
 *  - Blocos de mods: implicits (marcados "(implicit)"), runas "(rune)", explicits.
 *  - Blocos de uma linha só com flags: "Corrupted", "Unidentified", "Mirrored".
 *  - Texto livre: descrição de currency/gemas e flavour text de únicos.
 *
 * Na cópia avançada (Ctrl+Alt+C) cada mod vem precedido de um cabeçalho
 *   { Prefix Modifier "Robust" (Tier: 3) — Life }
 * e cada valor vem com a faixa possível: "+89(80-99) to maximum Life".
 *
 * Estratégia: classificar cada bloco pelo conteúdo (e não pela posição), porque
 * a ordem e a presença dos blocos variam conforme o tipo de item.
 */
import { toTemplate } from './modText'
import { ItemParseError, type ItemMod, type ItemRarity, type ModKind, type ParsedItem } from './types'

const SEPARATOR = /^-{6,}$/
const KNOWN_RARITIES: ItemRarity[] = ['Normal', 'Magic', 'Rare', 'Unique', 'Currency', 'Gem']

/** Marcadores no fim da linha que indicam a origem do mod. */
const KIND_MARKERS: Array<[RegExp, ModKind]> = [
  [/\s*\(implicit\)$/i, 'implicit'],
  [/\s*\(rune\)$/i, 'rune'],
  [/\s*\(augment\)$/i, 'rune'],
  [/\s*\(enchant\)$/i, 'enchant'],
  [/\s*\(crafted\)$/i, 'crafted'],
  [/\s*\(fractured\)$/i, 'fractured'],
  [/\s*\(desecrated\)$/i, 'desecrated']
]

/** Linhas que são flags isoladas. */
const FLAG_LINES = new Set(['Corrupted', 'Unidentified', 'Mirrored', 'Split', 'Unmodifiable', 'Sanctified'])

/**
 * Chaves de propriedade conhecidas. Uma linha "Chave: valor" só é tratada como
 * propriedade se a chave começar com letra maiúscula e não for um mod (mods quase
 * nunca têm ": "; a exceção "Grants Skill:" é tratada à parte).
 */
const PROPERTY_LINE = /^([A-Z][A-Za-z' ]*?):\s*(.*)$/

/** Cabeçalho de mod da cópia avançada: { Prefix Modifier "Robust" (Tier: 3) — Life, Defences } */
const ADVANCED_HEADER = /^\{\s*(.+?)\s*\}$/

export function parseItem(rawText: string): ParsedItem {
  const text = rawText.replace(/\r\n?/g, '\n').trim()
  if (!text.startsWith('Item Class:') && !text.startsWith('Rarity:')) {
    throw new ItemParseError('O texto copiado não parece ser um item do Path of Exile 2.')
  }

  const blocks = splitBlocks(text)
  const header = blocks.shift()
  if (!header) throw new ItemParseError('Item sem cabeçalho.')

  const item = parseHeader(header)

  for (const block of blocks) {
    classifyBlock(block, item)
  }

  return item
}

function splitBlocks(text: string): string[][] {
  const blocks: string[][] = [[]]
  for (const rawLine of text.split('\n')) {
    const line = rawLine.trim()
    if (SEPARATOR.test(line)) {
      blocks.push([])
    } else if (line.length > 0) {
      blocks[blocks.length - 1]!.push(line)
    }
  }
  return blocks.filter((b) => b.length > 0)
}

function parseHeader(lines: string[]): ParsedItem {
  let itemClass = ''
  let rarity: ItemRarity = 'Unknown'
  const nameLines: string[] = []

  for (const line of lines) {
    if (line.startsWith('Item Class:')) itemClass = line.slice('Item Class:'.length).trim()
    else if (line.startsWith('Rarity:')) {
      const value = line.slice('Rarity:'.length).trim() as ItemRarity
      rarity = KNOWN_RARITIES.includes(value) ? value : 'Unknown'
    } else nameLines.push(line)
  }

  if (nameLines.length === 0) throw new ItemParseError('Item sem nome/base no cabeçalho.')

  // Raros e únicos identificados têm duas linhas (nome + base); os demais, uma.
  const hasName = nameLines.length >= 2
  const typeLine = nameLines[nameLines.length - 1]!
  return {
    itemClass,
    rarity,
    name: hasName ? nameLines[0] : undefined,
    typeLine,
    baseType: rarity === 'Magic' ? typeLine : typeLine.replace(/^Superior\s+/, ''),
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
}

function classifyBlock(lines: string[], item: ParsedItem): void {
  // Flags isoladas ("Corrupted").
  if (lines.every((l) => FLAG_LINES.has(l))) {
    for (const l of lines) applyFlag(l, item)
    return
  }

  // Nota de preço do vendedor.
  if (lines.length === 1 && lines[0]!.startsWith('Note:')) {
    item.note = lines[0]!.slice('Note:'.length).trim()
    return
  }

  // Bloco de mods da cópia avançada (tem cabeçalhos "{ ... }").
  if (lines.some((l) => ADVANCED_HEADER.test(l))) {
    item.isAdvanced = true
    parseAdvancedModBlock(lines, item)
    return
  }

  // Bloco de propriedades: todas as linhas no formato "Chave: valor" (ou a
  // linha de tags de uma gema, como "Spell, AoE, Fire", que vem junto delas).
  const isPropertyBlock = lines.every(
    (l, i) => (PROPERTY_LINE.test(l) && !l.startsWith('Grants Skill:')) || (i === 0 && isGemTagLine(l, item))
  )
  if (isPropertyBlock) {
    for (const l of lines) parsePropertyLine(l, item)
    return
  }

  // Habilidades concedidas pelo item.
  if (lines.every((l) => l.startsWith('Grants Skill:'))) {
    item.grantedSkills.push(...lines.map((l) => l.slice('Grants Skill:'.length).trim()))
    return
  }

  // Currency e gemas: o resto é texto descritivo, não mod.
  if (item.rarity === 'Currency' || item.rarity === 'Gem') {
    appendFlavour(lines, item)
    return
  }

  // Bloco só com mods marcados (implicit/rune/enchant...).
  const markedKinds = lines.map(detectKind)
  if (markedKinds.every((k) => k !== null)) {
    lines.forEach((l, i) => pushMod(buildMod(stripKindMarker(l), markedKinds[i]!), item))
    return
  }

  // Primeiro bloco "livre" depois das propriedades = explicits.
  // Blocos livres seguintes (em únicos) = flavour text.
  if (item.explicits.length === 0 && !item.unidentified && looksLikeModBlock(lines)) {
    for (const l of lines) {
      const kind = detectKind(l) ?? 'explicit'
      pushMod(buildMod(stripKindMarker(l), kind), item)
    }
    return
  }

  appendFlavour(lines, item)
}

function applyFlag(line: string, item: ParsedItem): void {
  if (line === 'Corrupted') item.corrupted = true
  else if (line === 'Unidentified') item.unidentified = true
  else if (line === 'Mirrored') item.mirrored = true
}

function isGemTagLine(line: string, item: ParsedItem): boolean {
  return item.rarity === 'Gem' && !line.includes(':') && line.includes(',')
}

function parsePropertyLine(line: string, item: ParsedItem): void {
  if (isGemTagLine(line, item)) {
    item.properties['Tags'] = line
    return
  }
  const match = PROPERTY_LINE.exec(line)
  if (!match) return
  const key = match[1]!.trim()
  const value = match[2]!.trim()
  const firstNumber = (s: string): number | undefined => {
    const m = /-?\d+(?:\.\d+)?/.exec(s.replace(/,/g, ''))
    return m ? Number(m[0]) : undefined
  }

  switch (key) {
    case 'Item Level':
      item.itemLevel = firstNumber(value)
      return
    case 'Quality':
      item.quality = firstNumber(value)
      return
    case 'Requires':
      parseRequiresLine(value, item)
      return
    case 'Requirements':
      return // cabeçalho do formato antigo; os valores vêm nas linhas seguintes
    case 'Str':
    case 'Strength':
      item.requirements.str = firstNumber(value)
      return
    case 'Dex':
    case 'Dexterity':
      item.requirements.dex = firstNumber(value)
      return
    case 'Int':
    case 'Intelligence':
      item.requirements.int = firstNumber(value)
      return
    case 'Level':
      // Em gemas, "Level" é o nível da gema; nos demais itens, requisito.
      if (item.rarity === 'Gem') item.gemLevel = firstNumber(value)
      else item.requirements.level = firstNumber(value)
      return
    case 'Stack Size': {
      const [cur, max] = value.replace(/,/g, '').split('/').map(Number)
      if (cur !== undefined && !Number.isNaN(cur)) {
        item.stackSize = { current: cur, max: max !== undefined && !Number.isNaN(max) ? max : cur }
      }
      return
    }
    case 'Sockets':
      item.sockets = value.split(/[\s-]+/).filter(Boolean).length
      return
    case 'Waystone Tier':
      item.waystoneTier = firstNumber(value)
      item.properties[key] = value
      return
    default:
      item.properties[key] = value
  }
}

/** "Level 65, 121 Str, 50 Dex" ou "Level 65, 121 (augmented) Str". */
function parseRequiresLine(value: string, item: ParsedItem): void {
  for (const part of value.split(',')) {
    const p = part.replace(/\(.*?\)/g, '').trim()
    const level = /^Level\s+(\d+)/i.exec(p)
    if (level) {
      item.requirements.level = Number(level[1])
      continue
    }
    const attr = /^(\d+)\s+(Str|Dex|Int)/i.exec(p)
    if (attr) {
      const key = attr[2]!.toLowerCase() as 'str' | 'dex' | 'int'
      item.requirements[key] = Number(attr[1])
    }
  }
}

function detectKind(line: string): ModKind | null {
  for (const [re, kind] of KIND_MARKERS) if (re.test(line)) return kind
  return null
}

function stripKindMarker(line: string): string {
  let out = line
  for (const [re] of KIND_MARKERS) out = out.replace(re, '')
  return out
}

/** Heurística: linhas de mod costumam ter números ou palavras típicas de mods. */
function looksLikeModBlock(lines: string[]): boolean {
  const modish = lines.filter(
    (l) => /\d/.test(l) || /\b(increased|reduced|more|less|Adds|to|Gain|Cannot)\b/.test(l)
  )
  return modish.length >= Math.ceil(lines.length / 2)
}

function buildMod(line: string, kind: ModKind): ItemMod {
  const { text, template, values, ranges } = toTemplate(line)
  const mod: ItemMod = { text, template, values, kind }
  if (ranges.some((r) => r !== null)) mod.ranges = ranges
  return mod
}

function pushMod(mod: ItemMod, item: ParsedItem): void {
  switch (mod.kind) {
    case 'implicit':
      item.implicits.push(mod)
      break
    case 'rune':
      item.runeMods.push(mod)
      break
    case 'enchant':
      item.enchants.push(mod)
      break
    default:
      item.explicits.push(mod)
  }
}

function appendFlavour(lines: string[], item: ParsedItem): void {
  const text = lines.join('\n')
  item.flavourText = item.flavourText ? `${item.flavourText}\n${text}` : text
}

/**
 * Cópia avançada. Cada cabeçalho "{ ... }" descreve as linhas seguintes até o
 * próximo cabeçalho. Exemplo de cabeçalhos:
 *   { Prefix Modifier "Robust" (Tier: 3) — Life }
 *   { Suffix Modifier "of the Volcano" (Tier: 3) — Elemental, Fire, Resistance }
 *   { Implicit Modifier — Attack }
 *   { Unique Modifier — Life }
 */
function parseAdvancedModBlock(lines: string[], item: ParsedItem): void {
  let current: Omit<ItemMod, 'text' | 'template' | 'values'> & { kind: ModKind } = { kind: 'explicit' }

  for (const line of lines) {
    const header = ADVANCED_HEADER.exec(line)
    if (header) {
      current = parseAdvancedHeader(header[1]!)
      continue
    }
    // Linhas de texto explicativo do jogo entre parênteses (ex.: lembretes) são ignoradas.
    if (/^\(.*\)$/.test(line)) continue

    const markerKind = detectKind(line)
    const mod = buildMod(stripKindMarker(line), markerKind ?? current.kind)
    if (current.affix) mod.affix = current.affix
    if (current.tier !== undefined) mod.tier = current.tier
    if (current.modName) mod.modName = current.modName
    if (current.tags) mod.tags = current.tags
    pushMod(mod, item)
  }
}

function parseAdvancedHeader(
  content: string
): { kind: ModKind } & Pick<ItemMod, 'affix' | 'tier' | 'modName' | 'tags'> {
  const [descriptor = '', tagPart] = content.split(/\s+[—–-]\s+/, 2)
  const result: { kind: ModKind } & Pick<ItemMod, 'affix' | 'tier' | 'modName' | 'tags'> = {
    kind: 'explicit'
  }

  if (/^Prefix/i.test(descriptor)) result.affix = 'prefix'
  else if (/^Suffix/i.test(descriptor)) result.affix = 'suffix'
  if (/Implicit/i.test(descriptor)) result.kind = 'implicit'
  else if (/Rune|Augment/i.test(descriptor)) result.kind = 'rune'
  else if (/Enchant/i.test(descriptor)) result.kind = 'enchant'
  else if (/Fractured/i.test(descriptor)) result.kind = 'fractured'
  else if (/Desecrated/i.test(descriptor)) result.kind = 'desecrated'
  else if (/Crafted/i.test(descriptor)) result.kind = 'crafted'

  const name = /"([^"]+)"/.exec(descriptor)
  if (name) result.modName = name[1]
  const tier = /Tier:\s*(\d+)/i.exec(descriptor)
  if (tier) result.tier = Number(tier[1])
  if (tagPart)
    result.tags = tagPart
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean)
  return result
}

/**
 * Itens mágicos vêm com prefixo/sufixo no nome ("Hale Ruby Ring of the Volcano").
 * Dada a lista de bases conhecidas (do endpoint /data/items do trade), devolve a
 * maior base contida no nome.
 */
export function resolveMagicBase(typeLine: string, knownBases: Iterable<string>): string | undefined {
  let best: string | undefined
  for (const base of knownBases) {
    if (typeLine.includes(base) && (!best || base.length > best.length)) best = base
  }
  return best
}
