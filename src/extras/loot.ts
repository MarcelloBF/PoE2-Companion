/**
 * "Vale pegar do chão": itens da liga atual que valem pelo menos X Exalted e têm mercado,
 * pelos preços do poe.ninja. Gera um trecho de filtro de loot para o usuário copiar;
 * o app nunca altera o filtro sozinho.
 */
import type { ExchangeOverview, ItemOverview } from '../services/poeNinja'
import type { LootRow } from '../shared/extras'
import { CATEGORY_LABELS } from '../farm/market'

export interface LootInput {
  exchanges: Array<{ type: string; overview: ExchangeOverview }>
  uniques: Array<{ type: string; overview: ItemOverview }>
  minExalted: number
  /** Mínimo negociado (em Divine) para itens de troca. */
  minVolumeDivine?: number
  /** Mínimo de anúncios para únicos. */
  minListings?: number
}

const label = (c: string) => CATEGORY_LABELS[c] ?? c

export function buildLootList(input: LootInput): LootRow[] {
  const minVolume = input.minVolumeDivine ?? 1
  const minListings = input.minListings ?? 10
  let exPerDiv: number | undefined
  for (const { overview } of [...input.exchanges, ...input.uniques]) {
    exPerDiv ??= overview.core?.rates?.['exalted']
  }
  const toEx = (d: number) => (exPerDiv ? d * exPerDiv : undefined)
  const minDivine = exPerDiv ? input.minExalted / exPerDiv : Infinity
  const rows: LootRow[] = []

  for (const { type, overview } of input.exchanges) {
    const meta = new Map(overview.items.map((i) => [i.id, i]))
    for (const line of overview.lines) {
      const m = meta.get(line.id)
      if (!m || line.primaryValue < minDivine) continue
      if (line.volumePrimaryValue !== undefined && line.volumePrimaryValue < minVolume) continue
      rows.push({
        name: m.name,
        baseType: m.name,
        category: label(m.category ?? type),
        kind: 'stackable',
        valueDivine: line.primaryValue,
        valueExalted: toEx(line.primaryValue),
        volumeDivine: line.volumePrimaryValue
      })
    }
  }
  for (const { type, overview } of input.uniques) {
    for (const line of overview.lines) {
      if (line.primaryValue < minDivine) continue
      if (line.listingCount !== undefined && line.listingCount < minListings) continue
      rows.push({
        name: line.variant ? `${line.name} (${line.variant})` : line.name,
        baseType: line.baseType,
        category: label(type),
        kind: 'unique',
        valueDivine: line.primaryValue,
        valueExalted: toEx(line.primaryValue),
        listings: line.listingCount
      })
    }
  }
  return rows.sort((a, b) => b.valueDivine - a.valueDivine)
}

/** Trecho no formato de filtro de loot do PoE (Show / BaseType). */
export function filterSnippet(rows: LootRow[], minExalted: number, league = ''): string {
  const quote = (names: string[]) =>
    [...new Set(names)]
      .sort()
      .map((n) => `"${n}"`)
      .join(' ')
  const stack = rows.filter((r) => r.kind === 'stackable').map((r) => r.baseType)
  const uniqueBases = rows.filter((r) => r.kind === 'unique').map((r) => r.baseType)
  const lines = [
    `# PoE2 Companion - itens que valem >= ${minExalted} Exalted${league ? ` (${league})` : ''}`,
    '# Gerado pelos preços do poe.ninja. Cole no topo do seu filtro se quiser; o app não mexe nele.',
    ''
  ]
  if (stack.length) {
    lines.push('Show', `\tBaseType == ${quote(stack)}`, '\tSetFontSize 45', '\tSetBorderColor 255 200 0', '')
  }
  if (uniqueBases.length) {
    lines.push(
      '# Únicos: o filtro só enxerga a base, e outras únicas podem usar a mesma base.',
      'Show',
      '\tRarity Unique',
      `\tBaseType == ${quote(uniqueBases)}`,
      '\tSetFontSize 45',
      '\tSetBorderColor 175 96 37',
      ''
    )
  }
  return lines.join('\n')
}
