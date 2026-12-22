/**
 * Planejador: monta caminhos candidatos a partir de currency-rules.json e das essências,
 * e decide o próximo passo de cada caminho para um item (o simulador usa a mesma decisão,
 * então o checklist mostrado e a simulação seguem a mesma receita).
 */
import type { CraftItem, CraftPath, CraftTarget, CurrencyRulesFile, EssenceData } from '../shared/crafting'
import {
  familySide,
  requiredMet,
  resolveAction,
  stillPossible,
  targetStatus,
  type CraftAction
} from './craftOps'
import { tierOf, type CraftData } from './modPool'

export type { CraftPath, PathKind } from '../shared/crafting'

/** Quantos Chaos tentar por base antes de trocar de base (caminho "chaos"). */
export const CHAOS_PER_BASE = 30

const ESSENCE_ORDER: EssenceData['grade'][] = ['lesser', 'normal', 'greater']

/** Essência mais barata (menor grau) que garante um objetivo obrigatório nesta base. */
export function bestEssence(data: CraftData, base: string, targets: CraftTarget[]): EssenceData | undefined {
  const b = data.base(base)
  if (!b) return undefined
  const options = data.file.essences
    .filter((e) => e.mode === 'magicToRare')
    .flatMap((e) => {
      const o = e.outcomes.find((x) => x.itemClasses.includes(b.itemClass))
      const mod = o?.modId ? data.mod(o.modId) : undefined
      const t = mod && targets.find((x) => x.required && x.family === mod.family)
      return mod && t && tierOf(data, b, mod) > 0 && tierOf(data, b, mod) <= t.maxTier ? [e] : []
    })
  return options.sort((a, b2) => ESSENCE_ORDER.indexOf(a.grade) - ESSENCE_ORDER.indexOf(b2.grade))[0]
}

function sideOfUnmet(
  data: CraftData,
  item: CraftItem,
  targets: CraftTarget[]
): 'prefix' | 'suffix' | undefined {
  const sides = new Set(
    targetStatus(data, item, targets)
      .filter((s) => !s.met && s.target.required)
      .map((s) => familySide(data, item.base, s.target.family))
  )
  return sides.size === 1 ? [...sides][0] : undefined
}

export function candidatePaths(
  data: CraftData,
  rules: CurrencyRulesFile,
  item: CraftItem,
  targets: CraftTarget[]
): CraftPath[] {
  const has = (name: string) => rules.currencies.some((c) => c.name === name && !c.listOnly)
  const paths: CraftPath[] = []
  const variants = item.rarity === 'normal' && item.mods.length === 0 ? [true] : [false, true]
  const ess = bestEssence(data, item.base, targets)
  const omensOk = rules.omens.some((o) => o.effect === 'onlyPrefix' && o.appliesTo === 'exalt')
  for (const fromScratch of variants) {
    const start = fromScratch ? 'Base normal nova' : 'Item atual'
    const tag = fromScratch ? '' : ' (item atual)'
    const restart = fromScratch
      ? 'Se não der mais para completar, comece outra base.'
      : 'Se não der mais para completar, pare.'
    paths.push({
      id: `slam${fromScratch ? '' : '-current'}`,
      kind: 'slam',
      title: `Transmutation → Augmentation → Regal → Exalted${tag}`,
      fromScratch,
      checklist: [
        `${start}: Transmutation (vira mágico) e Augmentation se tiver espaço.`,
        'Regal Orb (vira raro).',
        'Exalted Orb até completar ou encher os slots.',
        restart
      ]
    })
    if (omensOk && has('Exalted Orb')) {
      paths.push({
        id: `omen${fromScratch ? '' : '-current'}`,
        kind: 'omenExalt',
        title: `Igual, mas com Omen de Exaltation no lado que falta${tag}`,
        fromScratch,
        checklist: [
          `${start}: Transmutation, Augmentation e Regal.`,
          'Quando só faltar prefixo (ou só sufixo): Omen of Sinistral (ou Dextral) Exaltation + Exalted Orb.',
          'Exalted Orb normal enquanto faltar dos dois lados.',
          restart
        ]
      })
    }
    if (ess && (fromScratch || item.rarity !== 'rare')) {
      paths.push({
        id: `essence${fromScratch ? '' : '-current'}`,
        kind: 'essence',
        title: `${ess.name} + Exalted${tag}`,
        fromScratch,
        essence: ess.name,
        checklist: [
          `${start}: Transmutation (vira mágico).`,
          `${ess.name} (vira raro com o mod garantido).`,
          'Exalted Orb até completar ou encher os slots.',
          restart
        ]
      })
    }
    if (fromScratch && has('Orb of Alchemy')) {
      paths.push({
        id: 'alchemy',
        kind: 'alchemy',
        title: 'Alchemy + Exalted',
        fromScratch,
        checklist: [
          'Base normal nova: Orb of Alchemy (raro com 4 mods).',
          'Exalted Orb até completar ou encher.',
          restart
        ]
      })
    }
    if (has('Chaos Orb') && (fromScratch || item.rarity === 'rare')) {
      paths.push({
        id: `chaos${fromScratch ? '' : '-current'}`,
        kind: 'chaos',
        title: fromScratch ? 'Alchemy + Chaos' : 'Chaos no item atual',
        fromScratch,
        checklist: [
          fromScratch ? 'Base normal nova: Orb of Alchemy.' : 'Item atual (raro).',
          `Chaos Orb até aparecer o que falta (até ${CHAOS_PER_BASE} por base).`,
          'Cuidado: o Chaos também pode tirar um mod que você queria.',
          restart
        ]
      })
    }
  }
  return paths
}

export type NextStep = { action: CraftAction } | { done: true } | { restart: string }

/** Próximo passo do caminho para o item. `chaosUsed` = Chaos já usados nesta base. */
export function nextStep(
  data: CraftData,
  rules: CurrencyRulesFile,
  path: CraftPath,
  item: CraftItem,
  targets: CraftTarget[],
  chaosUsed = 0
): NextStep {
  if (requiredMet(data, item, targets)) return { done: true }
  const usable = (action: CraftAction): NextStep | undefined =>
    resolveAction(data, rules, item, action).ok ? { action } : undefined

  if (path.kind === 'chaos') {
    if (item.rarity !== 'rare')
      return usable({ currency: 'Orb of Alchemy' }) ?? { restart: 'não deu para usar Alchemy' }
    if (chaosUsed >= CHAOS_PER_BASE) return { restart: `${CHAOS_PER_BASE} Chaos sem sucesso` }
    return usable({ currency: 'Chaos Orb' }) ?? { restart: 'Chaos não serve neste item' }
  }
  if (!stillPossible(data, rules, item, targets)) return { restart: 'sem slot para o que falta' }

  if (item.rarity === 'normal') {
    if (path.kind === 'alchemy')
      return usable({ currency: 'Orb of Alchemy' }) ?? { restart: 'Alchemy indisponível' }
    return usable({ currency: 'Orb of Transmutation' }) ?? { restart: 'Transmutation indisponível' }
  }
  if (item.rarity === 'magic') {
    if (path.kind === 'essence' && path.essence) {
      return (
        usable({ currency: path.essence }) ?? { restart: 'a essência não pode ser usada (grupo já existe)' }
      )
    }
    if (item.mods.length < 2) {
      const aug = usable({ currency: 'Orb of Augmentation' })
      if (aug) return aug
    }
    return usable({ currency: 'Regal Orb' }) ?? { restart: 'Regal indisponível' }
  }
  if (path.kind === 'omenExalt') {
    const side = sideOfUnmet(data, item, targets)
    if (side) {
      const omen = side === 'prefix' ? 'Omen of Sinistral Exaltation' : 'Omen of Dextral Exaltation'
      const withOmen = usable({ currency: 'Exalted Orb', omens: [omen] })
      if (withOmen) return withOmen
    }
  }
  return usable({ currency: 'Exalted Orb' }) ?? { restart: 'item cheio' }
}
