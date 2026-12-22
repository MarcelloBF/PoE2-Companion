/**
 * Histórico do agente de upgrade: cada pedido e o resultado completo.
 */
import type { Database } from '../services/db'
import type { UpgradeHistoryEntry, UpgradeResult } from '../shared/upgrade'

interface Row {
  id: number
  created_at: number
  title: string
  slot: string | null
  found: number
  cheapest_exalted: number | null
}

export class UpgradeHistoryStore {
  constructor(private readonly db: Database) {}

  save(league: string, result: UpgradeResult): number {
    const cheapest = result.candidates[0]?.price.exalted
    const res = this.db
      .prepare(
        `INSERT INTO upgrade_history (created_at, league, title, slot, found, cheapest_exalted, result_json)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        result.createdAt,
        league,
        result.needLabel,
        result.slot?.slot ?? null,
        result.candidates.length,
        cheapest ?? null,
        JSON.stringify(result)
      )
    return Number(res.lastInsertRowid)
  }

  list(limit = 30): UpgradeHistoryEntry[] {
    const rows = this.db
      .prepare(
        `SELECT id, created_at, title, slot, found, cheapest_exalted
         FROM upgrade_history ORDER BY created_at DESC, id DESC LIMIT ?`
      )
      .all(limit) as unknown as Row[]
    return rows.map((r) => ({
      id: r.id,
      createdAt: r.created_at,
      title: r.title,
      slot: r.slot ?? undefined,
      found: r.found,
      cheapestExalted: r.cheapest_exalted ?? undefined
    }))
  }

  get(id: number): UpgradeResult | undefined {
    const row = this.db.prepare('SELECT result_json FROM upgrade_history WHERE id = ?').get(id) as
      { result_json: string } | undefined
    return row ? (JSON.parse(row.result_json) as UpgradeResult) : undefined
  }
}
