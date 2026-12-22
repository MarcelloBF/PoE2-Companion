/**
 * Diário de craft: o que você gastou de verdade e se deu certo, comparado ao que o app
 * esperava. Se o real fica sempre bem acima do esperado, os pesos estimados dos mods
 * que você quer provavelmente são menores: corrija em mods-overrides.json.
 */
import type { Database } from '../services/db'
import type { CraftTarget } from '../shared/crafting'

export interface JournalInput {
  base: string
  pathTitle: string
  targets: CraftTarget[]
  usage: Record<string, number>
  expectedCostExalted?: number
  actualCostExalted: number
  success: boolean
  dataPatch: string
  notes?: string
}

export interface JournalEntry extends JournalInput {
  id: number
  at: number
}

export interface JournalSummary {
  count: number
  successRate: number
  /** Soma do esperado e do real, só das entradas que têm as duas. */
  expectedTotal: number
  actualTotal: number
  /** real / esperado (1 = como previsto). */
  ratio?: number
  advice: string
}

interface Row {
  id: number
  at: number
  base: string
  path_title: string
  targets_json: string
  usage_json: string
  expected_cost_exalted: number | null
  actual_cost_exalted: number
  success: number
  data_patch: string
  notes: string
}

export class CraftJournal {
  constructor(private readonly db: Database) {}

  add(input: JournalInput, now = Date.now()): JournalEntry {
    const res = this.db
      .prepare(
        `INSERT INTO craft_journal (at, base, path_title, targets_json, usage_json, expected_cost_exalted,
           actual_cost_exalted, success, data_patch, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        now,
        input.base,
        input.pathTitle,
        JSON.stringify(input.targets),
        JSON.stringify(input.usage),
        input.expectedCostExalted ?? null,
        input.actualCostExalted,
        input.success ? 1 : 0,
        input.dataPatch,
        input.notes ?? ''
      )
    return { ...input, id: Number(res.lastInsertRowid), at: now }
  }

  /** Mais recentes primeiro. */
  list(): JournalEntry[] {
    const rows = this.db
      .prepare('SELECT * FROM craft_journal ORDER BY at DESC, id DESC')
      .all() as unknown as Row[]
    return rows.map((r) => {
      const e: JournalEntry = {
        id: r.id,
        at: r.at,
        base: r.base,
        pathTitle: r.path_title,
        targets: JSON.parse(r.targets_json) as CraftTarget[],
        usage: JSON.parse(r.usage_json) as Record<string, number>,
        actualCostExalted: r.actual_cost_exalted,
        success: r.success === 1,
        dataPatch: r.data_patch
      }
      if (r.expected_cost_exalted !== null) e.expectedCostExalted = r.expected_cost_exalted
      if (r.notes) e.notes = r.notes
      return e
    })
  }

  remove(id: number): void {
    this.db.prepare('DELETE FROM craft_journal WHERE id = ?').run(id)
  }

  summary(): JournalSummary {
    const list = this.list()
    const withBoth = list.filter((e) => e.expectedCostExalted !== undefined)
    const expectedTotal = withBoth.reduce((s, e) => s + (e.expectedCostExalted ?? 0), 0)
    const actualTotal = withBoth.reduce((s, e) => s + e.actualCostExalted, 0)
    const ratio = expectedTotal > 0 ? actualTotal / expectedTotal : undefined
    let advice = 'Registre alguns crafts para comparar o real com o esperado.'
    if (ratio !== undefined && withBoth.length >= 3) {
      if (ratio > 1.5)
        advice =
          'Você está gastando bem mais que o esperado: os pesos estimados dos mods que você quer devem ser menores. Ajuste em mods-overrides.json.'
      else if (ratio < 0.67)
        advice =
          'Você está gastando menos que o esperado: pode ser sorte, ou os mods que você quer são mais comuns que a estimativa.'
      else advice = 'O gasto real está perto do esperado.'
    } else if (ratio !== undefined) {
      advice = 'Ainda são poucos registros para tirar conclusão (mínimo 3).'
    }
    return {
      count: list.length,
      successRate: list.length ? list.filter((e) => e.success).length / list.length : 0,
      expectedTotal,
      actualTotal,
      ...(ratio !== undefined ? { ratio } : {}),
      advice
    }
  }
}
