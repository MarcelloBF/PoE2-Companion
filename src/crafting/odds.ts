/**
 * Calculadora de passo: para uma currency (com omens) no item atual, a chance de pegar
 * um mod desejado, de vir no tier pedido, de "estragar", tentativas e custo esperados.
 *
 * Conta exata quando a ação adiciona 1 mod (enumera cada resultado possível). Quando
 * adiciona mais de um (Alchemy, Omen of Greater Exaltation), sorteia 4.000 vezes com
 * semente fixa. Os pesos são estimativa (regra 8) e a explicação diz isso.
 */
import type { CraftItem, CraftTarget, CurrencyRulesFile, StepOdds } from '../shared/crafting'

export type { StepOdds } from '../shared/crafting'
import {
  addPoolOptions,
  applyAction,
  removableMods,
  removesMod,
  resolveAction,
  stillPossible,
  targetStatus,
  type CraftAction,
  type ResolvedAction,
  type TargetStatus
} from './craftOps'
import { buildPool, tierOf, type CraftData } from './modPool'
import { mulberry32 } from './random'

interface Outcome {
  p: number
  item: CraftItem
}

const SAMPLES = 4000

export const pct = (p: number): string =>
  `${(p * 100).toLocaleString('pt-BR', { maximumFractionDigits: p < 0.01 ? 2 : 1 })}%`

export function targetsStatus(data: CraftData, item: CraftItem, targets: CraftTarget[]): TargetStatus[] {
  return targetStatus(data, item, targets)
}

/** Todos os resultados possíveis da ação, com a chance de cada um. */
function outcomes(
  data: CraftData,
  rules: CurrencyRulesFile,
  item: CraftItem,
  action: ResolvedAction
): { list: Outcome[]; sampled: boolean } {
  const opts = addPoolOptions(action)
  if (opts.count > 1) {
    const rng = mulberry32(12345)
    const list: Outcome[] = []
    for (let i = 0; i < SAMPLES; i++)
      list.push({ p: 1 / SAMPLES, item: applyAction(data, rules, item, action, rng) })
    return { list, sampled: true }
  }
  // Primeiro a remoção (cada mod removível tem a mesma chance), depois a adição.
  let afterRemoval: Outcome[] = [{ p: 1, item }]
  if (removesMod(action)) {
    const victims = removableMods(data, item, action.omens)
    afterRemoval = victims.length
      ? victims.map((v) => ({
          p: 1 / victims.length,
          item: { ...item, mods: item.mods.filter((m) => m !== v) }
        }))
      : [{ p: 1, item }]
  }
  const list: Outcome[] = []
  for (const r of afterRemoval) {
    if (action.kind === 'essence') {
      list.push({
        p: r.p,
        item: {
          ...r.item,
          rarity: 'rare',
          mods: action.modId ? [...r.item.mods, { modId: action.modId }] : r.item.mods
        }
      })
      continue
    }
    const a = action.rule.action
    if (a === 'annul') {
      list.push(r)
      continue
    }
    const shaped: CraftItem = {
      ...r.item,
      rarity: a === 'transmute' ? 'magic' : a === 'regal' ? 'rare' : r.item.rarity
    }
    const pool = buildPool(data, rules, shaped, opts)
    if (pool.totalWeight <= 0) {
      list.push({ p: r.p, item: shaped })
      continue
    }
    for (const e of pool.entries) {
      if (e.blocked) continue
      list.push({ p: r.p * e.chance, item: { ...shaped, mods: [...shaped.mods, { modId: e.mod.id }] } })
    }
  }
  return { list, sampled: false }
}

export function stepOdds(
  data: CraftData,
  rules: CurrencyRulesFile,
  item: CraftItem,
  targets: CraftTarget[],
  action: CraftAction,
  prices: Record<string, number> = {}
): StepOdds {
  const omens = action.omens ?? []
  const empty: StepOdds = {
    currency: action.currency,
    omens,
    applicable: false,
    pHit: 0,
    pFamily: 0,
    pTierGivenFamily: 0,
    pBrick: 0,
    pLoseDesired: 0,
    missingPrices: [],
    sampled: false,
    explanation: []
  }
  const resolved = resolveAction(data, rules, item, action)
  if (!resolved.ok) return { ...empty, reason: resolved.reason }
  const act = resolved.action
  const before = targetStatus(data, item, targets)
  const metBefore = new Set(before.filter((s) => s.met).map((s) => s.target.family))
  const possibleBefore = stillPossible(data, rules, item, targets)
  const { list, sampled } = outcomes(data, rules, item, act)

  let pHit = 0
  let pFamily = 0
  let pBrick = 0
  let pLose = 0
  for (const o of list) {
    const after = targetStatus(data, o.item, targets)
    const metAfter = after.filter((s) => s.met)
    const gained = metAfter.some((s) => !metBefore.has(s.target.family))
    const lost = [...metBefore].some((f) => !metAfter.some((s) => s.target.family === f))
    const famGained = after.some(
      (s) =>
        s.modId &&
        !before.find((b) => b.target.family === s.target.family)?.modId &&
        !metBefore.has(s.target.family)
    )
    if (gained) pHit += o.p
    if (famGained || gained) pFamily += o.p
    if (lost) pLose += o.p
    if ((lost && !gained) || (possibleBefore && !stillPossible(data, rules, o.item, targets) && !gained))
      pBrick += o.p
  }
  // Perda calculada pela remoção, não pelo resultado final (a essência pode repor o mesmo mod).
  if (removesMod(act)) {
    const victims = removableMods(data, item, act.omens)
    pLose = victims.length
      ? victims.filter((v) => targetStatus(data, { ...item, mods: [v] }, targets).some((s) => s.met)).length /
        victims.length
      : 0
  }

  const names = [action.currency, ...omens]
  const missing = names.filter((n) => prices[n] === undefined)
  const costPerTry = missing.length ? undefined : names.reduce((s, n) => s + (prices[n] ?? 0), 0)
  const expectedTries = pHit > 0 ? 1 / pHit : undefined

  const explanation = explain(data, rules, item, targets, act, { pHit, pFamily, sampled })
  explanation.push(
    `Os pesos são estimativa: iguais para todo mod que pode aparecer na base (fonte: ${data.file.dataVersion.source.split(' (')[0]}, patch ${data.file.dataVersion.patch}). Corrija em mods-overrides.json.`
  )
  return {
    ...empty,
    applicable: true,
    pHit,
    pFamily,
    pTierGivenFamily: pFamily > 0 ? pHit / pFamily : 0,
    pBrick,
    pLoseDesired: pLose,
    ...(expectedTries !== undefined ? { expectedTries } : {}),
    ...(costPerTry !== undefined ? { costPerTryExalted: costPerTry } : {}),
    ...(costPerTry !== undefined && expectedTries !== undefined
      ? { expectedCostExalted: costPerTry * expectedTries }
      : {}),
    missingPrices: missing,
    sampled,
    explanation
  }
}

function explain(
  data: CraftData,
  rules: CurrencyRulesFile,
  item: CraftItem,
  targets: CraftTarget[],
  act: ResolvedAction,
  r: { pHit: number; pFamily: number; sampled: boolean }
): string[] {
  const out: string[] = []
  const base = data.base(item.base)!
  const unmet = targetStatus(data, item, targets).filter((s) => !s.met)
  if (act.kind === 'essence') {
    const mod = act.modId ? data.mod(act.modId) : undefined
    const outcome = act.essence.outcomes.find((o) => o.itemClasses.includes(base.itemClass))
    const tier = mod ? tierOf(data, base, mod) : 0
    out.push(
      `${act.essence.name} garante: ${outcome?.text ?? '?'}${tier ? ` (tier ${tier} nesta base)` : ''}.`
    )
    const t = mod && targets.find((x) => x.family === mod.family)
    if (t && tier > t.maxTier)
      out.push(`Mas o objetivo pede tier ${t.maxTier} ou melhor, então essa essência não serve.`)
    if (act.essence.mode === 'rareReplace') out.push('Antes, remove 1 mod aleatório do item.')
    return out
  }
  const opts = addPoolOptions(act)
  if (removesMod(act)) {
    const n = removableMods(data, item, act.omens).length
    out.push(`Remove 1 de ${n} mod(s) que podem sair (1/${n} cada).`)
  }
  if (opts.count === 0) return out
  if (r.sampled) {
    out.push(
      `Adiciona ${opts.count} mods; a chance foi medida sorteando ${SAMPLES.toLocaleString('pt-BR')} vezes.`
    )
  } else if (!removesMod(act)) {
    const shaped: CraftItem = {
      ...item,
      rarity: act.rule.action === 'transmute' ? 'magic' : act.rule.action === 'regal' ? 'rare' : item.rarity
    }
    const pool = buildPool(data, rules, shaped, opts)
    const wanted = pool.entries.filter(
      (e) => !e.blocked && unmet.some((s) => s.target.family === e.mod.family && e.tier <= s.target.maxTier)
    )
    const w = wanted.reduce((s, e) => s + e.weight, 0)
    out.push(
      `Peso dos mods desejados / peso total = ${w.toLocaleString('pt-BR')} / ${pool.totalWeight.toLocaleString('pt-BR')} = ${pct(r.pHit)}.`
    )
    if (opts.minModLevel)
      out.push(`${act.rule.name}: só mods de nível ${opts.minModLevel}+ (menos opções ruins).`)
    if (opts.side) out.push(`Omen: só ${opts.side === 'prefix' ? 'prefixos' : 'sufixos'}.`)
  } else {
    out.push(`Depois adiciona 1 mod; ${pct(r.pHit)} é a média sobre qual mod sai.`)
  }
  if (r.pFamily > r.pHit) out.push(`Vir a família desejada em qualquer tier: ${pct(r.pFamily)}.`)
  return out
}
