/**
 * Monta a busca do agente de upgrade na API trade2 e as versões "relaxadas".
 *
 * Filtros (todos num grupo "and"):
 *  - GANHAR: o que falta + o que o item atual já dá (o novo precisa repor isso).
 *    Usa o filtro "pseudo" de total quando existe: "+#% total to Fire Resistance"
 *    soma fogo, "todas as elementais" e mods duplos ("fogo e frio").
 *  - MANTER: mods importantes do item atual, com mínimo um pouco abaixo do valor atual.
 *  - Requisito de nível que eu tenho. Atributos NÃO vão no filtro: a API descarta itens sem
 *    o requisito (ex.: anéis) quando há um máximo. O agente confere os atributos depois.
 *  - Categoria do slot (anel, botas...). Armas: a base do item atual.
 *  - Orçamento: preço máximo em "Exalted Orb Equivalent".
 * "Mais dano" usa um grupo "weight" (soma ponderada) com os pesos do perfil, e o item
 * novo precisa somar mais que o atual. A ordem é sempre do mais barato para o mais caro.
 */
import type { ParsedItem } from '../parser/types'
import { tradeCategoryFor } from '../services/rareQuery'
import type { TradeQuery, TradeStatFilter } from '../services/trade'
import type { StatIndex } from '../services/tradeStats'
import type { ProfileWeight } from '../shared/build'
import type { TradeStatus } from '../shared/settings'
import type { SlotCandidate, UpgradeFilterInfo, UpgradeNeed } from '../shared/upgrade'
import { NEEDS, skillLevelTemplate } from './needs'

/** Ao relaxar, os mínimos dos mods mantidos caem para esta porcentagem do valor atual. */
export const RELAXED_KEEP_PERCENT = 70

const ARMOUR_SLOTS = new Set(['Helmet', 'Body Armour', 'Gloves', 'Boots', 'Weapon 2'])

export interface UpgradePlan {
  slot: SlotCandidate
  /** "Item Class" do slot (Rings, Boots...). Vazio para armas. */
  itemClass: string
  currentItem?: ParsedItem
  need: UpgradeNeed
  /** Mínimo do que precisa ganhar (o que falta + o que o item atual já dá). */
  gainMin: number
  requirements: { level?: number; str?: number; dex?: number; int?: number }
  budgetExalted?: number
  status: TradeStatus
  /** Pesos do perfil ("mais dano"). */
  weights?: ProfileWeight[]
  /** O que foi relaxado em relação à busca original. */
  relaxed: string[]
}

export interface BuiltUpgradeQuery {
  query: TradeQuery
  filters: UpgradeFilterInfo[]
  /** Mods que não têm filtro no trade (ficaram de fora). */
  ignored: string[]
}

/** Equivalente "pseudo" (total) de um template, quando existe. */
const PSEUDO_FOR: Record<string, string> = {
  '#% to Fire Resistance': '#% total to Fire Resistance',
  '#% to Cold Resistance': '#% total to Cold Resistance',
  '#% to Lightning Resistance': '#% total to Lightning Resistance',
  '#% to Chaos Resistance': '#% total to Chaos Resistance',
  '# to maximum Life': '# total maximum Life',
  '# to maximum Mana': '# total maximum Mana',
  '# to Strength': '# total to Strength',
  '# to Dexterity': '# total to Dexterity',
  '# to Intelligence': '# total to Intelligence'
}

const EQUIPMENT_DEFENCE: Partial<Record<UpgradeNeed['kind'], { filter: string; property: string }>> = {
  'energy-shield': { filter: 'es', property: 'Energy Shield' },
  armour: { filter: 'ar', property: 'Armour' },
  evasion: { filter: 'ev', property: 'Evasion' }
}

/** ID do filtro do trade para um template (pseudo > explicit > implicit). */
export function statIdFor(stats: StatIndex, template: string, slot: string): string | undefined {
  const pseudo = PSEUDO_FOR[template]
  if (pseudo) {
    const id = stats.lookup('pseudo', pseudo)
    if (id) return id
  }
  if (template === '# to maximum Energy Shield' && !ARMOUR_SLOTS.has(slot)) {
    const id = stats.lookup('pseudo', '# total maximum Energy Shield')
    if (id) return id
  }
  const preferLocal = ARMOUR_SLOTS.has(slot)
  return (
    stats.findForMod({ template, kind: 'explicit' }, { preferLocal }) ??
    stats.findForMod({ template, kind: 'implicit' }, { preferLocal })
  )
}

/** Soma ponderada do item atual com os pesos do perfil. */
export function weightedScore(item: ParsedItem | undefined, weights: ProfileWeight[]): number {
  if (!item) return 0
  let score = 0
  for (const mod of [...item.implicits, ...item.explicits]) {
    const w = weights.find((x) => x.template === mod.template)?.weight ?? 0
    const v = mod.values[0]
    if (w > 0 && v !== undefined && v > 0) score += w * v
  }
  return score
}

export function buildUpgradeQuery(plan: UpgradePlan, stats: StatIndex): BuiltUpgradeQuery {
  const def = NEEDS[plan.need.kind]
  const info: UpgradeFilterInfo[] = []
  const ignored: string[] = []
  const and = new Map<string, TradeStatFilter>()
  const addAnd = (id: string, min: number) => {
    const prev = and.get(id)?.value?.min ?? 0
    and.set(id, { id, value: { min: Math.max(prev, min) } })
  }
  const statGroups: NonNullable<TradeQuery['query']['stats']> = []
  const filters: NonNullable<TradeQuery['query']['filters']> = {}
  const unit = def.unit ?? ''

  // 1) O que preciso GANHAR
  const defence = EQUIPMENT_DEFENCE[plan.need.kind]
  if (plan.need.kind === 'damage') {
    const weights = (plan.weights ?? []).filter((w) => w.weight > 0)
    const wf: TradeStatFilter[] = []
    for (const w of weights) {
      const id = statIdFor(stats, w.template, plan.slot.slot)
      if (id && !wf.some((f) => f.id === id)) wf.push({ id, value: { weight: w.weight } })
    }
    const current = weightedScore(plan.currentItem, weights)
    const min = Math.max(1, Math.ceil(current * 1.1))
    statGroups.push({ type: 'weight', filters: wf, value: { min } })
    info.push({
      kind: 'gain',
      label: `Soma ponderada dos mods do perfil ≥ ${min} (o item atual soma ${Math.round(current)})`
    })
  } else if (defence && ARMOUR_SLOTS.has(plan.slot.slot)) {
    const base = Number(plan.currentItem?.properties[defence.property] ?? 0) || 0
    const min = Math.ceil(base + plan.gainMin)
    const equipment = (filters['equipment_filters'] ??= { filters: {} })
    equipment.filters[defence.filter] = { min }
    info.push({ kind: 'gain', label: `${def.label} do item ≥ ${min}` })
  } else {
    const template = plan.need.kind === 'skill-level' ? skillLevelTemplate(plan.need) : undefined
    const id = template
      ? statIdFor(stats, template, plan.slot.slot)
      : def.pseudo
        ? stats.lookup('pseudo', def.pseudo)
        : def.mods[0] && typeof def.mods[0].template === 'string'
          ? statIdFor(stats, def.mods[0].template, plan.slot.slot)
          : undefined
    if (id) {
      addAnd(id, plan.gainMin)
      info.push({ kind: 'gain', label: `${def.label} total ≥ ${plan.gainMin}${unit}` })
    } else {
      ignored.push(def.label)
    }
  }

  // 2) O que preciso MANTER
  for (const k of plan.slot.keep) {
    const id = statIdFor(stats, k.template, plan.slot.slot)
    if (!id) {
      ignored.push(k.label)
      continue
    }
    addAnd(id, k.min)
    info.push({ kind: 'keep', label: `Manter ${k.label} (mín. ${k.min})` })
  }
  if (and.size > 0) statGroups.unshift({ type: 'and', filters: [...and.values()] })

  // 3) Nível que eu tenho (atributos são conferidos depois, em meetsRequirements)
  const r = plan.requirements
  if (r.level !== undefined) {
    filters['req_filters'] = { filters: { lvl: { max: r.level } } }
    info.push({ kind: 'requirement', label: `Nível exigido até ${r.level}` })
  }

  // 4) Tipo do item
  const query: TradeQuery = {
    query: { status: { option: plan.status }, stats: statGroups, filters },
    sort: { price: 'asc' }
  }
  const category = tradeCategoryFor(plan.itemClass || plan.currentItem?.itemClass || '')
  if (category) {
    filters['type_filters'] = { filters: { category: { option: category } } }
    info.push({ kind: 'type', label: `Categoria: ${plan.itemClass}` })
  } else if (plan.currentItem?.baseType) {
    query.query.type = plan.currentItem.baseType
    info.push({ kind: 'type', label: `Base: ${plan.currentItem.baseType}` })
  }

  // 5) Orçamento
  if (plan.budgetExalted !== undefined && plan.budgetExalted > 0) {
    const max = Math.floor(plan.budgetExalted * 100) / 100
    filters['trade_filters'] = { filters: { price: { max } } }
    info.push({ kind: 'budget', label: `Preço até ${max} Exalted (equivalente)` })
  }

  return { query, filters: info, ignored }
}

/**
 * Versões cada vez mais soltas da busca (a primeira é a original):
 *  1. mínimos dos mods mantidos caem para 70% do valor atual;
 *  2. depois, um a um, sai o mod mantido menos importante.
 */
export function relaxPlans(plan: UpgradePlan): UpgradePlan[] {
  const plans: UpgradePlan[] = [plan]
  let current = plan
  const lowered = current.slot.keep.map((k) => {
    const min = Number.isInteger(k.value)
      ? Math.floor((k.value * RELAXED_KEEP_PERCENT) / 100)
      : Math.floor(k.value * RELAXED_KEEP_PERCENT) / 100
    return { ...k, min: Math.min(k.min, min) }
  })
  if (lowered.some((k, i) => k.min !== current.slot.keep[i]!.min)) {
    current = {
      ...current,
      slot: { ...current.slot, keep: lowered },
      relaxed: [...current.relaxed, `mínimos dos mods mantidos reduzidos para ${RELAXED_KEEP_PERCENT}%`]
    }
    plans.push(current)
  }
  while (current.slot.keep.length > 0) {
    const order = [...current.slot.keep].sort((a, b) => a.weight - b.weight)
    const drop = order[0]!
    current = {
      ...current,
      slot: { ...current.slot, keep: current.slot.keep.filter((k) => k !== drop) },
      relaxed: [...current.relaxed, `sem ${drop.label}`]
    }
    plans.push(current)
  }
  return plans
}
