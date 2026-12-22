/**
 * Custo de troca: o que eu perco ao tirar o item atual de cada slot.
 *
 * Para cada mod do item atual (runas ficam de fora: o item novo vem com as dele):
 *  - mods que já contam para a necessidade não são "perdidos": o item novo precisa
 *    repor esse valor (needOnItem) além do que falta;
 *  - o peso vem do perfil de valor (buildProfile). Mods fora do perfil pesam 0;
 *  - o painel de status pode aumentar o peso: se tirar o mod deixa uma resistência
 *    abaixo do cap ou um atributo abaixo do exigido, o mod precisa ser mantido;
 *  - peso >= 1: o mod entra na busca como "manter" (mínimo = keepPercent% do valor atual);
 *    abaixo disso pode ser perdido.
 * O custo é a soma dos pesos. Itens únicos custam mais (os efeitos deles não existem em raros).
 */
import { RES_CAP } from '../build/compare'
import type { ImportedBuild } from '../build/types'
import type { ItemMod } from '../parser/types'
import type { BuildProfile } from '../shared/build'
import { slotLabel } from '../shared/build'
import type { KeptMod, NeedKind, SlotCandidate, UpgradeNeed } from '../shared/upgrade'
import { modContribution, modCountsForNeed, NEEDS, needContribution } from './needs'

/** Peso mínimo para um mod ser mantido na busca. */
export const KEEP_WEIGHT = 1
/** Custo de um mod sem importância (só para desempatar: slot vazio vem antes). */
const TRIVIAL_COST = 0.1
/** Custo extra de trocar um item único. */
const UNIQUE_COST = 5

export interface RankSlotsInput {
  need: UpgradeNeed
  character: ImportedBuild
  profile?: BuildProfile
  /** Porcentagem do valor atual exigida nos mods mantidos (padrão 90). */
  keepPercent: number
  /** Texto do mod em português. */
  label?: (mod: ItemMod) => string
}

const GUARDS: Array<{ kind: NeedKind; stat: string; pt: string; req?: string }> = [
  { kind: 'fire-res', stat: 'FireResist', pt: 'resistência a fogo' },
  { kind: 'cold-res', stat: 'ColdResist', pt: 'resistência a frio' },
  { kind: 'lightning-res', stat: 'LightningResist', pt: 'resistência a raio' },
  { kind: 'str', stat: 'Str', pt: 'Força', req: 'ReqStr' },
  { kind: 'dex', stat: 'Dex', pt: 'Destreza', req: 'ReqDex' },
  { kind: 'int', stat: 'Int', pt: 'Inteligência', req: 'ReqInt' }
]

/** "o Anel 2", "as Luvas", "a Armadura"... */
export function slotWithArticle(slot: string): string {
  const label = slotLabel(slot)
  if (slot === 'Gloves' || slot === 'Boots') return `as ${label}`
  if (slot === 'Body Armour' || /^Weapon/.test(slot)) return `a ${label}`
  return `o ${label}`
}

/** O painel de status exige manter este mod? Devolve o motivo. */
function guardReason(
  mod: ItemMod,
  stats: Record<string, number>,
  needKind: NeedKind
): { weight: number; reason: string } | undefined {
  for (const g of GUARDS) {
    if (g.kind === needKind) continue
    const contrib = modContribution(g.kind, mod)
    const value = stats[g.stat]
    if (contrib <= 0 || value === undefined) continue
    if (g.req) {
      const required = stats[g.req] ?? 0
      if (value - contrib < required)
        return { weight: 2, reason: `sem ele faltaria ${g.pt} para os requisitos (${required})` }
    } else if (value - contrib < RES_CAP) {
      return { weight: 1.5, reason: `sem ele sua ${g.pt} cairia para ${value - contrib}%` }
    }
  }
  return undefined
}

function modValue(mod: ItemMod): number | undefined {
  if (mod.values.length === 0) return undefined
  return mod.values.length >= 2 ? (mod.values[0]! + mod.values[1]!) / 2 : mod.values[0]!
}

export function rankSlots(input: RankSlotsInput): SlotCandidate[] {
  const { need, character, profile, keepPercent } = input
  const label = input.label ?? ((m: ItemMod) => m.text)
  const pct = Math.min(100, Math.max(0, keepPercent)) / 100
  const weightOf = (template: string) =>
    profile ? (profile.weights.find((w) => w.template === template)?.weight ?? 0) : 1

  const out: SlotCandidate[] = []
  for (const slot of NEEDS[need.kind].slots) {
    const item = character.slots.find((s) => s.slot === slot)?.item
    const where = slotWithArticle(slot)
    if (!item) {
      out.push({
        slot,
        unique: false,
        cost: 0,
        reasoning: `${capitalize(slotLabel(slot))} está vazio: nada a perder`,
        keep: [],
        dropped: [],
        needOnItem: 0
      })
      continue
    }

    const mods = [...item.implicits, ...item.explicits]
    const needOnItem = needContribution(need.kind, item, need)
    const itemName = item.name ?? item.baseType

    if (item.rarity === 'Unique') {
      const cost = UNIQUE_COST + mods.reduce((sum, m) => sum + weightOf(m.template), 0)
      out.push({
        slot,
        itemName,
        unique: true,
        cost,
        reasoning: `${capitalize(where)} é o único ${itemName}: trocar tira os efeitos especiais dele`,
        keep: [],
        dropped: mods.map(label),
        needOnItem
      })
      continue
    }

    const keep: KeptMod[] = []
    const dropped: string[] = []
    let cost = 0
    for (const mod of mods) {
      if (modCountsForNeed(need, mod)) continue
      let weight = weightOf(mod.template)
      let reason: string | undefined
      const guard = guardReason(mod, character.stats, need.kind)
      if (guard) {
        weight = Math.max(weight, guard.weight)
        reason = guard.reason
      }
      const value = modValue(mod)
      if (weight >= KEEP_WEIGHT && value !== undefined && value > 0) {
        const min = Number.isInteger(value) ? Math.floor(value * pct) : Math.floor(value * pct * 100) / 100
        keep.push({ template: mod.template, label: label(mod), value, min, weight, reason })
        cost += weight
      } else {
        dropped.push(label(mod))
        cost += weight > 0 ? weight : TRIVIAL_COST
      }
    }

    let reasoning: string
    if (keep.length === 0) {
      reasoning =
        dropped.length === 0
          ? `trocar ${where} não perde nada importante`
          : `trocar ${where} perde só ${dropped.join(', ')}`
    } else {
      reasoning = `trocar ${where} precisa manter ${keep.map((k) => k.label).join(', ')}`
      if (dropped.length > 0) reasoning += `; pode perder ${dropped.join(', ')}`
    }
    out.push({ slot, itemName, unique: false, cost: round(cost), reasoning, keep, dropped, needOnItem })
  }

  return out.sort((a, b) => Number(a.unique) - Number(b.unique) || a.cost - b.cost)
}

function round(n: number): number {
  return Math.round(n * 100) / 100
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1)
}
