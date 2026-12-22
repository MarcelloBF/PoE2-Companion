/**
 * Sessões de farm e seus registros no SQLite.
 */
import type { Database } from '../services/db'
import type { FarmEntry, FarmEntryKind, FarmEntrySource, FarmSession } from '../shared/farm'

interface SessionRow {
  id: number
  strategy_id: string
  strategy_name: string
  mechanic: string
  character: string
  league: string
  started_at: number
  ended_at: number | null
  active_ms: number
  running_since: number | null
  maps: number
  status: FarmSession['status']
  exalted_per_divine: number | null
}

interface EntryRow {
  id: number
  session_id: number
  at: number
  kind: FarmEntryKind
  name: string
  quantity: number
  unit_divine: number
  total_divine: number
  source: FarmEntrySource
  is_map: number
}

function toSession(r: SessionRow): FarmSession {
  const s: FarmSession = {
    id: r.id,
    strategyId: r.strategy_id,
    strategyName: r.strategy_name,
    mechanic: r.mechanic,
    character: r.character,
    league: r.league,
    startedAt: r.started_at,
    activeMs: r.active_ms,
    maps: r.maps,
    status: r.status
  }
  if (r.ended_at !== null) s.endedAt = r.ended_at
  if (r.running_since !== null) s.runningSince = r.running_since
  if (r.exalted_per_divine !== null) s.exaltedPerDivine = r.exalted_per_divine
  return s
}

function toEntry(r: EntryRow): FarmEntry {
  const e: FarmEntry = {
    id: r.id,
    sessionId: r.session_id,
    at: r.at,
    kind: r.kind,
    name: r.name,
    quantity: r.quantity,
    unitDivine: r.unit_divine,
    totalDivine: r.total_divine,
    source: r.source
  }
  if (r.is_map) e.map = true
  return e
}

export class FarmStore {
  constructor(private readonly db: Database) {
    db.exec('PRAGMA foreign_keys = ON;')
  }

  create(s: Omit<FarmSession, 'id'>): FarmSession {
    const res = this.db
      .prepare(
        `INSERT INTO farm_sessions (strategy_id, strategy_name, mechanic, character, league, started_at,
           ended_at, active_ms, running_since, maps, status, exalted_per_divine)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        s.strategyId,
        s.strategyName,
        s.mechanic,
        s.character,
        s.league,
        s.startedAt,
        s.endedAt ?? null,
        s.activeMs,
        s.runningSince ?? null,
        s.maps,
        s.status,
        s.exaltedPerDivine ?? null
      )
    return { ...s, id: Number(res.lastInsertRowid) }
  }

  update(s: FarmSession): void {
    this.db
      .prepare(
        `UPDATE farm_sessions SET ended_at = ?, active_ms = ?, running_since = ?, maps = ?, status = ?,
           character = ? WHERE id = ?`
      )
      .run(s.endedAt ?? null, s.activeMs, s.runningSince ?? null, s.maps, s.status, s.character, s.id)
  }

  get(id: number): FarmSession | undefined {
    const r = this.db.prepare('SELECT * FROM farm_sessions WHERE id = ?').get(id) as SessionRow | undefined
    return r ? toSession(r) : undefined
  }

  /** Sessão aberta (rodando ou pausada), se houver. */
  active(): FarmSession | undefined {
    const r = this.db
      .prepare(`SELECT * FROM farm_sessions WHERE status != 'finished' ORDER BY started_at DESC LIMIT 1`)
      .get() as SessionRow | undefined
    return r ? toSession(r) : undefined
  }

  list(limit = 500): FarmSession[] {
    const rows = this.db
      .prepare('SELECT * FROM farm_sessions ORDER BY started_at DESC LIMIT ?')
      .all(limit) as unknown as SessionRow[]
    return rows.map(toSession)
  }

  remove(id: number): void {
    this.db.prepare('DELETE FROM farm_sessions WHERE id = ?').run(id)
  }

  addEntry(e: Omit<FarmEntry, 'id'>): FarmEntry {
    const res = this.db
      .prepare(
        `INSERT INTO farm_entries (session_id, at, kind, name, quantity, unit_divine, total_divine, source, is_map)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        e.sessionId,
        e.at,
        e.kind,
        e.name,
        e.quantity,
        e.unitDivine,
        e.totalDivine,
        e.source,
        e.map ? 1 : 0
      )
    return { ...e, id: Number(res.lastInsertRowid) }
  }

  removeEntry(id: number): FarmEntry | undefined {
    const r = this.db.prepare('SELECT * FROM farm_entries WHERE id = ?').get(id) as EntryRow | undefined
    if (!r) return undefined
    this.db.prepare('DELETE FROM farm_entries WHERE id = ?').run(id)
    return toEntry(r)
  }

  entries(sessionId: number): FarmEntry[] {
    const rows = this.db
      .prepare('SELECT * FROM farm_entries WHERE session_id = ? ORDER BY at DESC, id DESC')
      .all(sessionId) as unknown as EntryRow[]
    return rows.map(toEntry)
  }
}
