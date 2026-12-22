/** Histórico dos price checks já feitos (tabela price_history, gravada desde a Fase 1). */
import type { HistoryItem, HistoryRow } from '../shared/extras'

/** Agrupa por item + liga; o consultado mais recentemente primeiro. */
export function summarizeHistory(rows: HistoryRow[]): HistoryItem[] {
  const groups = new Map<string, HistoryRow[]>()
  for (const r of rows) {
    const key = `${r.league}|${r.rarity}|${r.itemName}|${r.baseType}`
    const list = groups.get(key) ?? []
    list.push(r)
    groups.set(key, list)
  }
  const items: HistoryItem[] = []
  for (const [key, list] of groups) {
    list.sort((a, b) => a.checkedAt - b.checkedAt)
    const priced = list.filter((r) => r.valueDivine !== undefined)
    const first = priced[0]
    const last = priced.at(-1)
    const values = priced.map((r) => r.valueDivine!)
    const lastRow = list.at(-1)!
    items.push({
      key,
      itemName: lastRow.itemName,
      baseType: lastRow.baseType,
      rarity: lastRow.rarity,
      league: lastRow.league,
      checks: list.length,
      firstAt: list[0]!.checkedAt,
      lastAt: lastRow.checkedAt,
      lastDivine: last?.valueDivine,
      lastExalted: last?.valueExalted,
      minDivine: values.length ? Math.min(...values) : undefined,
      maxDivine: values.length ? Math.max(...values) : undefined,
      changePercent:
        first && last && first !== last && first.valueDivine! > 0
          ? ((last.valueDivine! - first.valueDivine!) / first.valueDivine!) * 100
          : undefined,
      lastTradeUrl: [...list].reverse().find((r) => r.tradeUrl)?.tradeUrl,
      points: list.map((r) => ({
        at: r.checkedAt,
        divine: r.valueDivine,
        exalted: r.valueExalted,
        source: r.source
      }))
    })
  }
  return items.sort((a, b) => b.lastAt - a.lastAt)
}
