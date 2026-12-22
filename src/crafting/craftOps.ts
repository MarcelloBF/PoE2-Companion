/**
 * O que cada currency faz no item (segundo currency-rules.json), para a calculadora e a simulação.
 * Nada disso age no jogo: é só a conta do que pode acontecer quando VOCÊ usar a currency.
 */
import type {
  Affix,
  CraftItem,
  CraftTarget,
  CurrencyAction,
  CurrencyRule,
  CurrencyRulesFile,
  EssenceData,
  ItemMod,
  OmenRule
} from '../shared/crafting'
import { limitsFor, pickMod, tierOf, usedSlots, type CraftData, type PoolOptions } from './modPool'

export interface CraftAction {
  /** Nome da currency ou da essência. */
  currency: string
  omens?: string[]
}

export type ResolvedAction =
  | { kind: 'currency'; rule: CurrencyRule; omens: OmenRule[] }
  | { kind: 'essence'; essence: EssenceData; modId?: string; omens: OmenRule[] }

/** Acha a regra (ou a essência) pelo nome. Devolve o motivo quando não dá para usar no item. */
export function resolveAction(
  data: CraftData,
  rules: CurrencyRulesFile,
  item: CraftItem,
  action: CraftAction
): { ok: true; action: ResolvedAction } | { ok: false; reason: string } {
  const omens = (action.omens ?? [])
    .map((n) => rules.omens.find((o) => o.name === n))
    .filter((o): o is OmenRule => !!o)
  const rule = rules.currencies.find((c) => c.name === action.currency)
  const base = data.base(item.base)
  if (!base) return { ok: false, reason: 'Base desconhecida.' }
  if (rule) {
    if (rule.listOnly)
      return { ok: false, reason: `${rule.name}: ${rule.description} (não entra no cálculo)` }
    if (!rule.rarities.includes(item.rarity))
      return {
        ok: false,
        reason: `${rule.name} só funciona em item ${rule.rarities.map(rarityLabel).join(' ou ')}.`
      }
    if (rule.itemClasses?.length && !rule.itemClasses.includes(base.itemClass))
      return { ok: false, reason: `${rule.name} não funciona nesse tipo de item.` }
    for (const o of omens)
      if (o.appliesTo !== rule.action) return { ok: false, reason: `${o.name} não afeta ${rule.name}.` }
    return { ok: true, action: { kind: 'currency', rule, omens } }
  }
  const essence = data.file.essences.find((e) => e.name === action.currency)
  if (!essence) return { ok: false, reason: `Currency desconhecida: ${action.currency}` }
  const outcome = essence.outcomes.find((o) => o.itemClasses.includes(base.itemClass))
  if (!outcome) return { ok: false, reason: `${essence.name} não tem efeito nesse tipo de item.` }
  const need = essence.mode === 'magicToRare' ? 'magic' : 'rare'
  if (item.rarity !== need)
    return { ok: false, reason: `${essence.name} só funciona em item ${rarityLabel(need)}.` }
  for (const o of omens)
    if (o.appliesTo !== 'essence') return { ok: false, reason: `${o.name} não afeta essências.` }
  const mod = outcome.modId ? data.mod(outcome.modId) : undefined
  if (mod && essence.mode === 'magicToRare') {
    const groups = new Set(item.mods.flatMap((m) => data.mod(m.modId)?.groups ?? []))
    if (mod.groups.some((g) => groups.has(g)))
      return { ok: false, reason: `O item já tem um mod do grupo de ${mod.text}.` }
  }
  return {
    ok: true,
    action: { kind: 'essence', essence, ...(outcome.modId ? { modId: outcome.modId } : {}), omens }
  }
}

export function rarityLabel(r: string): string {
  return r === 'normal' ? 'normal' : r === 'magic' ? 'mágico' : 'raro'
}

export function sideOf(omens: OmenRule[]): Affix | undefined {
  if (omens.some((o) => o.effect === 'onlyPrefix')) return 'prefix'
  if (omens.some((o) => o.effect === 'onlySuffix')) return 'suffix'
  return undefined
}

/** Opções de pool para o mod que a ação adiciona. */
export function addPoolOptions(action: ResolvedAction): PoolOptions & { count: number } {
  if (action.kind === 'essence') return { count: 0 }
  const { rule, omens } = action
  const resultRarity = ({ transmute: 'magic', augment: 'magic', regal: 'rare', alchemy: 'rare' } as const)[
    rule.action as 'transmute'
  ]
  const side = sideOf(omens)
  const count = ADD_COUNT[rule.action] ?? 0
  return {
    count: count === 1 && omens.some((o) => o.effect === 'twoMods') ? 2 : count,
    ...(resultRarity ? { rarity: resultRarity } : {}),
    ...(rule.minModLevel ? { minModLevel: rule.minModLevel } : {}),
    ...(side && rule.action !== 'chaos' ? { side } : {})
  }
}

const ADD_COUNT: Partial<Record<CurrencyAction, number>> = {
  transmute: 1,
  augment: 1,
  regal: 1,
  alchemy: 4,
  exalt: 1,
  chaos: 1
}

/** Mods que podem sair numa remoção (Chaos, Annulment, essência Perfect), já com o efeito dos omens. */
export function removableMods(data: CraftData, item: CraftItem, omens: OmenRule[]): ItemMod[] {
  let list = item.mods.filter((m) => !m.fractured)
  if (omens.some((o) => o.effect === 'removeOnlyDesecrated')) list = list.filter((m) => m.desecrated)
  const side = sideOf(omens)
  if (side) list = list.filter((m) => data.mod(m.modId)?.affix === side)
  if (omens.some((o) => o.effect === 'removeLowestLevel') && list.length) {
    const lowest = Math.min(...list.map((m) => data.mod(m.modId)?.level ?? 0))
    list = list.filter((m) => (data.mod(m.modId)?.level ?? 0) === lowest)
  }
  return list
}

export function removesMod(action: ResolvedAction): boolean {
  if (action.kind === 'essence') return action.essence.mode === 'rareReplace'
  return action.rule.action === 'chaos' || action.rule.action === 'annul'
}

/** Aplica a ação com sorteio (para a simulação). */
export function applyAction(
  data: CraftData,
  rules: CurrencyRulesFile,
  item: CraftItem,
  action: ResolvedAction,
  rng: () => number
): CraftItem {
  let next: CraftItem = { ...item, mods: [...item.mods] }
  if (removesMod(action)) {
    const list = removableMods(data, next, action.omens)
    const victim = list[Math.floor(rng() * list.length)]
    if (victim) next.mods = next.mods.filter((m) => m !== victim)
  }
  if (action.kind === 'essence') {
    next.rarity = 'rare'
    if (action.modId) next.mods.push({ modId: action.modId })
    return next
  }
  const a = action.rule.action
  if (a === 'transmute') next.rarity = 'magic'
  if (a === 'regal' || a === 'alchemy') next.rarity = 'rare'
  if (a === 'alchemy') next.mods = []
  const opts = addPoolOptions(action)
  for (let i = 0; i < opts.count; i++) {
    const picked = pickMod(data, rules, next, opts, rng)
    if (!picked) break
    next = { ...next, mods: [...next.mods, { modId: picked.id }] }
  }
  return next
}

// ---------- Objetivos ----------

export interface TargetStatus {
  target: CraftTarget
  met: boolean
  modId?: string
  tier?: number
}

export function matchesTarget(data: CraftData, item: CraftItem, modId: string, target: CraftTarget): boolean {
  const mod = data.mod(modId)
  const base = data.base(item.base)
  if (!mod || !base || mod.family !== target.family) return false
  const tier = tierOf(data, base, mod)
  return tier > 0 && tier <= target.maxTier
}

export function targetStatus(data: CraftData, item: CraftItem, targets: CraftTarget[]): TargetStatus[] {
  const base = data.base(item.base)
  return targets.map((target) => {
    const found = item.mods.find((m) => data.mod(m.modId)?.family === target.family)
    if (!found || !base) return { target, met: false }
    const tier = tierOf(data, base, data.mod(found.modId)!)
    return { target, met: tier > 0 && tier <= target.maxTier, modId: found.modId, tier }
  })
}

export function requiredMet(data: CraftData, item: CraftItem, targets: CraftTarget[]): boolean {
  return targetStatus(data, item, targets).every((s) => s.met || !s.target.required)
}

/** Lado (prefixo/sufixo) de uma família na base. */
const sideCache = new WeakMap<CraftData, Map<string, Affix | undefined>>()
export function familySide(data: CraftData, base: string, family: string): Affix | undefined {
  let cache = sideCache.get(data)
  if (!cache) sideCache.set(data, (cache = new Map()))
  const key = `${base}|${family}`
  if (!cache.has(key)) {
    const b = data.base(base)
    cache.set(key, b ? data.spawnable(b).find((m) => m.family === family)?.affix : undefined)
  }
  return cache.get(key)
}

/**
 * Sem remover mods, ainda dá para chegar no objetivo? Falso se um obrigatório faltando
 * não tem mais slot no lado dele, ou se o grupo dele já está ocupado por um tier pior.
 */
export function stillPossible(
  data: CraftData,
  rules: CurrencyRulesFile,
  item: CraftItem,
  targets: CraftTarget[]
): boolean {
  const status = targetStatus(data, item, targets)
  const limits = limitsFor(rules, 'rare')
  const used = usedSlots(data, item)
  const need = { prefix: 0, suffix: 0 }
  for (const s of status) {
    if (s.met || !s.target.required) continue
    if (s.modId) return false // a família já está no item com tier pior
    const side = familySide(data, item.base, s.target.family)
    if (!side) return false
    need[side]++
  }
  return need.prefix <= limits.prefix - used.prefix && need.suffix <= limits.suffix - used.suffix
}
