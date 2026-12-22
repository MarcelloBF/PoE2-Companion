/**
 * Avaliação dos itens encontrados: texto no formato do PoB, o que ganho/perco em
 * relação ao item atual e como fica o painel de status.
 *
 * O painel "estimado" só soma os mods planos (resistências, vida, escudo, mana,
 * atributos). Não considera árvore, % aumentado nem multiplicadores, por isso leva o
 * rótulo "estimativa aproximada" (regra 9). Com o PoB configurado, o agente usa o
 * cálculo do PoB no lugar.
 */
import { RES_CAP, STAT_DEFS } from '../build/compare'
import { stripMarkup } from '../parser/modText'
import type { ItemMod, ParsedItem } from '../parser/types'
import type { TradeListing } from '../services/trade'
import type { NeedKind, StatChange } from '../shared/upgrade'
import { needContribution } from './needs'

type ModList = Array<string | { description: string }> | undefined

function lines(mods: ModList): string[] {
  return (mods ?? []).map((m) => stripMarkup(typeof m === 'string' ? m : m.description))
}

const RARITY: Record<string, string> = {
  Normal: 'NORMAL',
  Magic: 'MAGIC',
  Rare: 'RARE',
  Unique: 'UNIQUE'
}

/** Converte um anúncio do trade para o texto de item do Path of Building. */
export function listingToPobText(listing: TradeListing): string {
  const it = listing.item
  const out: string[] = [`Rarity: ${RARITY[it.rarity ?? 'Rare'] ?? 'RARE'}`]
  if (it.name) out.push(it.name)
  out.push(it.rarity === 'Magic' ? it.typeLine : it.baseType)
  if (it.ilvl !== undefined) out.push(`Item Level: ${it.ilvl}`)
  if (it.quality) out.push(`Quality: ${it.quality}`)
  const level = it.requirements?.find((r) => r.name === 'Level')?.values[0]?.[0]
  if (level) out.push(`LevelReq: ${level}`)
  const implicits = lines(it.implicitMods)
  out.push(`Implicits: ${implicits.length}`)
  out.push(...implicits)
  out.push(...lines(it.enchantMods).map((l) => `{enchant}${l}`))
  out.push(...lines(it.runeMods).map((l) => `{rune}${l}`))
  out.push(...lines(it.fracturedMods).map((l) => `{fractured}${l}`))
  out.push(...lines(it.explicitMods))
  out.push(...lines(it.desecratedMods).map((l) => `{desecrated}${l}`))
  out.push(...lines(it.craftedMods).map((l) => `{crafted}${l}`))
  if (it.corrupted) out.push('Corrupted')
  return out.join('\n')
}

/** O personagem consegue usar o item? (nível e atributos exigidos pelo anúncio) */
export function meetsRequirements(
  listing: TradeListing,
  mine: { level?: number; str?: number; dex?: number; int?: number }
): boolean {
  for (const r of listing.item.requirements ?? []) {
    const name = stripMarkup(r.name)
    const value = Number(r.values[0]?.[0])
    if (!Number.isFinite(value)) continue
    const have =
      name === 'Level'
        ? mine.level
        : /^Str/.test(name)
          ? mine.str
          : /^Dex/.test(name)
            ? mine.dex
            : /^Int/.test(name)
              ? mine.int
              : undefined
    if (have !== undefined && value > have) return false
  }
  return true
}

function totals(item: ParsedItem | undefined): Map<string, { total: number; mod: ItemMod }> {
  const map = new Map<string, { total: number; mod: ItemMod }>()
  if (!item) return map
  for (const mod of [...item.implicits, ...item.explicits, ...item.runeMods]) {
    const v = mod.values[0] ?? 0
    const prev = map.get(mod.template)
    map.set(mod.template, { total: (prev?.total ?? 0) + v, mod: prev?.mod ?? mod })
  }
  return map
}

/** O que o item novo tem a mais e o que tem a menos que o atual. */
export function diffItems(
  current: ParsedItem | undefined,
  next: ParsedItem,
  translate: (mod: ItemMod) => string
): { gained: string[]; lost: string[] } {
  const a = totals(current)
  const b = totals(next)
  const gained: string[] = []
  const lost: string[] = []
  for (const [template, n] of b) {
    const c = a.get(template)
    if (!c || n.total > c.total) gained.push(translate(n.mod))
  }
  for (const [template, c] of a) {
    const n = b.get(template)
    if (!n) lost.push(translate(c.mod))
    else if (n.total < c.total) lost.push(`${translate(c.mod)} (o novo tem ${n.total})`)
  }
  return { gained, lost }
}

const ESTIMATED: Array<{ key: string; kind?: NeedKind; template?: string; cap?: number; overCap?: string }> =
  [
    { key: 'Life', template: '# to maximum Life' },
    { key: 'EnergyShield', template: '# to maximum Energy Shield' },
    { key: 'Mana', template: '# to maximum Mana' },
    { key: 'FireResist', kind: 'fire-res', cap: RES_CAP, overCap: 'FireResistOverCap' },
    { key: 'ColdResist', kind: 'cold-res', cap: RES_CAP, overCap: 'ColdResistOverCap' },
    { key: 'LightningResist', kind: 'lightning-res', cap: RES_CAP, overCap: 'LightningResistOverCap' },
    { key: 'ChaosResist', kind: 'chaos-res', cap: RES_CAP, overCap: 'ChaosResistOverCap' },
    { key: 'Str', kind: 'str' },
    { key: 'Dex', kind: 'dex' },
    { key: 'Int', kind: 'int' }
  ]

function flat(item: ParsedItem | undefined, template: string): number {
  if (!item) return 0
  return [...item.implicits, ...item.explicits, ...item.runeMods]
    .filter((m) => m.template === template)
    .reduce((s, m) => s + (m.values[0] ?? 0), 0)
}

/** Painel de status estimado com o item novo no lugar do atual (só o que muda). */
export function estimateStats(
  stats: Record<string, number>,
  current: ParsedItem | undefined,
  next: ParsedItem
): StatChange[] {
  const out: StatChange[] = []
  for (const e of ESTIMATED) {
    const before = stats[e.key]
    if (before === undefined) continue
    const delta = e.kind
      ? needContribution(e.kind, next) - needContribution(e.kind, current)
      : flat(next, e.template!) - flat(current, e.template!)
    if (delta === 0) continue
    let after = before + (e.overCap ? (stats[e.overCap] ?? 0) : 0) + delta
    if (e.cap !== undefined) after = Math.min(e.cap, after)
    if (after === before) continue
    out.push(change(e.key, before, after))
  }
  return out
}

/** Diferenças calculadas pelo PoB (só os stats do painel que mudaram). */
export function pobStatChanges(before: Record<string, number>, after: Record<string, number>): StatChange[] {
  const out: StatChange[] = []
  for (const def of STAT_DEFS) {
    const b = before[def.key]
    const a = after[def.key]
    if (b === undefined && a === undefined) continue
    if (b !== undefined && a !== undefined && Math.abs(a - b) < 1e-6) continue
    out.push(change(def.key, b, a))
  }
  return out
}

function change(key: string, before: number | undefined, after: number | undefined): StatChange {
  const def = STAT_DEFS.find((d) => d.key === key)
  const c: StatChange = { key, label: def?.label ?? key, before, after }
  if (def?.unit) c.unit = def.unit
  return c
}
