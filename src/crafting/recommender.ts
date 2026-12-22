/**
 * "O que eu devo craftar?": para cada slot, os mods que a build mais quer (buildProfile)
 * que podem aparecer na base, um craft concreto (caminhos de pathPlanner + simulação) e
 * o ganho por Divine.
 *
 * Regra 9: o ganho aqui é "estimativa aproximada" (peso do perfil x qualidade do tier),
 * não um número do Path of Building. A tela mostra isso junto do valor.
 */
import type { ParsedItem } from '../parser/types'
import type { BuildProfile } from '../shared/build'
import type { Affix, CraftItem, CraftTarget, CurrencyRulesFile } from '../shared/crafting'
import { requiredMet, targetStatus } from './craftOps'
import { itemFromParsed, modTemplates } from './itemMatch'
import { limitsFor, usedSlots, type CraftData } from './modPool'
import { candidatePaths, type CraftPath } from './pathPlanner'
import { simulatePath, type SimResult } from './simulate'

export interface SlotInput {
  slot: string
  base: string
  itemLevel: number
  /** Item que o personagem usa hoje (opcional). */
  current?: ParsedItem
}

export interface RecommendInput {
  profile: BuildProfile
  slots: SlotInput[]
  prices: Record<string, number>
  exaltedPerDivine: number
  runs?: number
  seed?: number
  /** Quantos mods pedir por craft (padrão 2). */
  maxTargets?: number
}

export interface CraftOption {
  path: CraftPath
  sim: SimResult
  costDivine: number
  /** Ganho esperado por Divine gasto (0 quando faltam preços). */
  gainPerDivine: number
}

export interface Recommendation {
  slot: string
  base: string
  itemLevel: number
  targets: Array<CraftTarget & { label: string; weight: number; affix: Affix }>
  gainPoints: number
  gainSource: 'estimativa aproximada'
  options: CraftOption[]
  best?: CraftOption
  /** Comentário sobre o item atual (espaço livre, o que já tem). */
  currentNote?: string
}

const TIER_GOAL = 3

export function recommendCrafts(
  data: CraftData,
  rules: CurrencyRulesFile,
  input: RecommendInput
): Recommendation[] {
  const out: Recommendation[] = []
  for (const slot of input.slots) {
    const base = data.base(slot.base)
    if (!base) continue
    const wanted = input.profile.weights.filter((w) => w.weight > 0).sort((a, b) => b.weight - a.weight)

    // Família de cada mod da build que existe nesta base (só mods de uma linha).
    const targets: Recommendation['targets'] = []
    const usedGroups = new Set<string>()
    let gainPoints = 0
    for (const w of wanted) {
      if (targets.length >= (input.maxTargets ?? 2)) break
      const mods = data
        .spawnable(base)
        .filter(
          (m) =>
            m.level <= slot.itemLevel &&
            modTemplates(m.text).length === 1 &&
            modTemplates(m.text)[0] === w.template
        )
      const first = mods[0]
      if (!first || targets.some((t) => t.family === first.family)) continue
      if (first.groups.some((g) => usedGroups.has(g))) continue
      first.groups.forEach((g) => usedGroups.add(g))
      const tiers = data.familyTiers(base, first.family, first.affix).filter((m) => m.level <= slot.itemLevel)
      const maxTier = Math.min(TIER_GOAL, tiers.length)
      const mid = (i: number) => {
        const s = tiers[i]?.stats[0]
        return s ? (s.min + s.max) / 2 : 0
      }
      const quality = mid(0) > 0 ? mid(maxTier - 1) / mid(0) : 1
      gainPoints += w.weight * quality
      targets.push({
        family: first.family,
        maxTier,
        required: true,
        label: w.label,
        weight: w.weight,
        affix: first.affix
      })
    }
    if (!targets.length) continue

    const fresh: CraftItem = { base: base.name, itemLevel: slot.itemLevel, rarity: 'normal', mods: [] }
    const options: CraftOption[] = candidatePaths(data, rules, fresh, targets).map((path, i) => {
      const sim = simulatePath(data, rules, fresh, targets, path, {
        runs: input.runs ?? 2000,
        seed: (input.seed ?? 1) + i,
        prices: input.prices
      })
      const costDivine = sim.meanCost / Math.max(1, input.exaltedPerDivine)
      const gainPerDivine =
        sim.missingPrices.length || costDivine <= 0 ? 0 : (gainPoints * sim.successRate) / costDivine
      return { path, sim, costDivine, gainPerDivine }
    })
    options.sort((a, b) => b.gainPerDivine - a.gainPerDivine || a.costDivine - b.costDivine)

    const rec: Recommendation = {
      slot: slot.slot,
      base: base.name,
      itemLevel: slot.itemLevel,
      targets,
      gainPoints,
      gainSource: 'estimativa aproximada',
      options,
      ...(options[0] ? { best: options[0] } : {})
    }
    if (slot.current) {
      const note = currentNote(data, rules, slot.current, targets)
      if (note) rec.currentNote = note
    }
    out.push(rec)
  }
  const score = (r: Recommendation) => r.best?.gainPerDivine ?? 0
  return out.sort((a, b) => score(b) - score(a))
}

function currentNote(
  data: CraftData,
  rules: CurrencyRulesFile,
  parsed: ParsedItem,
  targets: CraftTarget[]
): string | undefined {
  const { item, error } = itemFromParsed(data, parsed)
  if (error) return undefined
  if (requiredMet(data, item, targets)) return 'O item atual já tem esses mods no tier pedido.'
  if (item.rarity !== 'rare') return 'O item atual não é raro: dá para seguir o caminho a partir dele.'
  const used = usedSlots(data, item)
  const limits = limitsFor(rules, 'rare')
  const missing = targetStatus(data, item, targets).filter((s) => !s.met)
  const blocked = missing.filter((s) => {
    const t = targets.find((x) => x.family === s.target.family) as
      (CraftTarget & { affix?: Affix }) | undefined
    return t?.affix ? used[t.affix] >= limits[t.affix] : false
  })
  if (blocked.length)
    return 'O item atual não tem espaço no lado que falta: use Orb of Annulment (com Omen Sinistral/Dextral para escolher o lado) — arrisca tirar um mod bom — ou comece de uma base nova.'
  return 'O item atual tem espaço: dá para tentar Exalted (com omen do lado certo) direto nele.'
}

export type { SimResult }
