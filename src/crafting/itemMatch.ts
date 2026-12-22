/**
 * Liga o item copiado do jogo (parser da Fase 1) aos mods da poe2wiki:
 * compara o template do mod e o valor com as faixas de cada tier.
 */
import { resolveMagicBase } from '../parser/itemParser'
import type { ParsedItem } from '../parser/types'
import type { CraftItem, CraftMod, CraftRarity, ItemMod } from '../shared/crafting'
import type { CraftData } from './modPool'

const RANGE = /[+-]?\((-?\d+(?:\.\d+)?)-(-?\d+(?:\.\d+)?)\)/g
const NUMBER = /(?<![A-Za-z])[+-]?\d+(?:\.\d+)?/g

/** "+(41-45)% to Fire Resistance" -> ["#% to Fire Resistance"]. Mods híbridos têm mais de um. */
export function modTemplates(text: string): string[] {
  return text
    .split(' / ')
    .map((line) => line.replace(RANGE, '#').replace(NUMBER, '#').trim())
    .filter(Boolean)
}

/** Faixas de cada linha do texto da wiki (a primeira faixa da linha). */
function lineRanges(text: string): Array<{ min: number; max: number } | undefined> {
  return text.split(' / ').map((line) => {
    const m = new RegExp(RANGE.source).exec(line)
    if (m) return { min: Number(m[1]), max: Number(m[2]) }
    const n = new RegExp(NUMBER.source).exec(line)
    return n ? { min: Math.abs(Number(n[0])), max: Math.abs(Number(n[0])) } : undefined
  })
}

const RARITY: Partial<Record<ParsedItem['rarity'], CraftRarity>> = {
  Normal: 'normal',
  Magic: 'magic',
  Rare: 'rare'
}

export interface MatchResult {
  item: CraftItem
  /** Linhas de mod que não deu para reconhecer. */
  unmatched: string[]
  error?: string
}

export function itemFromParsed(data: CraftData, parsed: ParsedItem): MatchResult {
  const names = data.file.bases.map((b) => b.name)
  const baseName = data.base(parsed.baseType)
    ? parsed.baseType
    : (resolveMagicBase(parsed.typeLine, names) ?? parsed.baseType)
  const base = data.base(baseName)
  const rarity = RARITY[parsed.rarity]
  const empty: CraftItem = {
    base: baseName,
    itemLevel: parsed.itemLevel ?? 1,
    rarity: rarity ?? 'normal',
    mods: []
  }
  if (!base)
    return { item: empty, unmatched: [], error: `Base "${baseName}" não está nos dados de crafting.` }
  if (!rarity)
    return { item: empty, unmatched: [], error: 'Só dá para craftar itens normais, mágicos ou raros.' }

  const pool = data.spawnable(base)
  const mods: ItemMod[] = []
  const unmatched: string[] = []
  for (const line of parsed.explicits) {
    // Linha já coberta por um mod híbrido reconhecido antes.
    if (
      mods.some(
        (m) =>
          modTemplates(data.mod(m.modId)?.text ?? '').length > 1 &&
          modTemplates(data.mod(m.modId)!.text).includes(line.template)
      )
    )
      continue
    // Dois mods do mesmo grupo não convivem: se o grupo já está no item, a linha é de um híbrido.
    const usedGroups = new Set(mods.flatMap((m) => data.mod(m.modId)?.groups ?? []))
    const candidates = pool.filter(
      (m) => modTemplates(m.text).includes(line.template) && !m.groups.some((g) => usedGroups.has(g))
    )
    const picked = pickCandidate(candidates, line.template, line.values[0], line.modName)
    if (!picked) {
      unmatched.push(line.text)
      continue
    }
    if (mods.some((m) => m.modId === picked.id)) continue // segunda linha de um mod híbrido
    const mod: ItemMod = { modId: picked.id }
    if (line.kind === 'fractured') mod.fractured = true
    if (line.kind === 'desecrated') mod.desecrated = true
    mods.push(mod)
  }
  return { item: { base: baseName, itemLevel: parsed.itemLevel ?? 1, rarity, mods }, unmatched }
}

function pickCandidate(
  candidates: CraftMod[],
  template: string,
  value: number | undefined,
  modName: string | undefined
): CraftMod | undefined {
  if (!candidates.length) return undefined
  if (modName) {
    const byName = candidates.find((c) => c.name === modName)
    if (byName) return byName
  }
  // Prefere o mod de uma linha só; híbrido só se não houver outro.
  const single = candidates.filter((c) => modTemplates(c.text).length === 1)
  const list = single.length ? single : candidates
  if (value === undefined) return list[0]
  const v = Math.abs(value)
  let best: CraftMod | undefined
  let bestDist = Infinity
  for (const c of list) {
    const idx = modTemplates(c.text).indexOf(template)
    const r = lineRanges(c.text)[idx]
    if (!r) continue
    const lo = Math.min(Math.abs(r.min), Math.abs(r.max))
    const hi = Math.max(Math.abs(r.min), Math.abs(r.max))
    const dist = v < lo ? lo - v : v > hi ? v - hi : 0
    if (dist < bestDist) {
      best = c
      bestDist = dist
    }
  }
  return best
}
