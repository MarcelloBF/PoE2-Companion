/**
 * Peças comuns da aba Crafting: formatação e o selo "estimativa" (regra 8).
 */
import { FlaskConical } from 'lucide-react'
import type { CraftingInfo, PoolEntryView } from '../../../shared/crafting'
import { formatCurrency } from '../../../shared/format'

export function chance(p: number | undefined): string {
  if (p === undefined || !Number.isFinite(p)) return '—'
  if (p === 0) return '0%'
  if (p < 0.0001) return '<0,01%'
  return `${(p * 100).toLocaleString('pt-BR', { maximumFractionDigits: p < 0.01 ? 2 : 1 })}%`
}

export function num(n: number | undefined, digits = 1): string {
  if (n === undefined || !Number.isFinite(n)) return '—'
  return n.toLocaleString('pt-BR', { maximumFractionDigits: digits })
}

/** Custo em Exalted, com o valor em Divine ao lado quando passa de 1 Divine. */
export function exCost(ex: number | undefined, perDivine?: number): string {
  if (ex === undefined || !Number.isFinite(ex)) return 'sem preço'
  const base = formatCurrency(ex, 'exalted')
  if (perDivine && ex >= perDivine) return `${base} (${formatCurrency(ex / perDivine, 'divine')})`
  return base
}

/** Selo obrigatório em toda porcentagem: é estimativa, com fonte e patch. */
export function EstimateBadge({ info }: { info?: CraftingInfo }): React.JSX.Element | null {
  if (!info) return null
  return (
    <span
      className="chip inline-flex items-center gap-1 text-[11px] text-amber-300"
      title="A wiki só diz se um mod pode aparecer. Por isso a chance de cada mod é aproximada (todos com o mesmo peso), e você pode corrigir em Mods possíveis."
    >
      <FlaskConical size={12} />
      estimativa · {info.dataVersion.source.split(' (')[0]} · patch {info.dataVersion.patch}
      {info.overridesCount > 0 && ` · ${info.overridesCount} peso(s) seus`}
    </span>
  )
}

export function modLabel(e: Pick<PoolEntryView, 'text' | 'textPt'>): string {
  return e.textPt ?? e.text
}

export function affixLabel(a: 'prefix' | 'suffix'): string {
  return a === 'prefix' ? 'Prefixo' : 'Sufixo'
}

export function rarityLabel(r: string): string {
  return r === 'normal' ? 'Normal' : r === 'magic' ? 'Mágico' : 'Raro'
}

export interface FamilyOption {
  family: string
  affix: 'prefix' | 'suffix'
  /** Texto do melhor tier (para mostrar). */
  label: string
  tiers: number
  buildMod: boolean
}

/** Famílias do pool (uma por família), com o texto do tier 1. */
export function familiesFromPool(entries: PoolEntryView[]): FamilyOption[] {
  const map = new Map<string, FamilyOption>()
  for (const e of entries) {
    const cur = map.get(e.family)
    if (!cur) {
      map.set(e.family, {
        family: e.family,
        affix: e.affix,
        label: modLabel(e),
        tiers: e.tier,
        buildMod: e.buildMod
      })
    } else {
      if (e.tier === 1) cur.label = modLabel(e)
      cur.tiers = Math.max(cur.tiers, e.tier)
      cur.buildMod ||= e.buildMod
    }
  }
  return [...map.values()].sort(
    (a, b) =>
      Number(b.buildMod) - Number(a.buildMod) ||
      a.affix.localeCompare(b.affix) ||
      a.label.localeCompare(b.label)
  )
}
