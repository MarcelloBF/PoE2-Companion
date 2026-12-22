/**
 * Guarda as builds importadas no SQLite.
 * Cada build tem um papel: "reference" (a que quero seguir) ou "character" (meu personagem).
 * Só uma de cada papel fica ativa por vez; é a que entra na comparação.
 */
import type { Database } from '../services/db'
import type { BuildProfile, BuildRole, SavedBuildInfo } from '../shared/build'
import { summarize } from './compare'
import type { ImportedBuild } from './types'

interface Row {
  id: number
  role: BuildRole
  active: number
  imported_at: number
  data_json: string
  profile_json: string | null
}

export class BuildStore {
  constructor(private readonly db: Database) {}

  save(role: BuildRole, build: ImportedBuild, now = Date.now()): SavedBuildInfo {
    this.db.exec('BEGIN')
    try {
      this.db.prepare('UPDATE builds SET active = 0 WHERE role = ?').run(role)
      const res = this.db
        .prepare('INSERT INTO builds (role, name, active, imported_at, data_json) VALUES (?, ?, 1, ?, ?)')
        .run(role, build.name, now, JSON.stringify(build))
      this.db.exec('COMMIT')
      return this.info(Number(res.lastInsertRowid))!
    } catch (err) {
      this.db.exec('ROLLBACK')
      throw err
    }
  }

  list(): SavedBuildInfo[] {
    const rows = this.db.prepare('SELECT * FROM builds ORDER BY imported_at DESC').all() as unknown as Row[]
    return rows.map(toInfo)
  }

  info(id: number): SavedBuildInfo | undefined {
    const row = this.row(id)
    return row ? toInfo(row) : undefined
  }

  get(id: number): ImportedBuild | undefined {
    const row = this.row(id)
    return row ? (JSON.parse(row.data_json) as ImportedBuild) : undefined
  }

  /** Build ativa de um papel, com o id. */
  active(role: BuildRole): { id: number; build: ImportedBuild } | undefined {
    const row = this.db.prepare('SELECT * FROM builds WHERE role = ? AND active = 1').get(role) as unknown as
      Row | undefined
    return row ? { id: row.id, build: JSON.parse(row.data_json) as ImportedBuild } : undefined
  }

  /** Regrava a build (ex.: stats recalculados pelo PoB). */
  update(id: number, build: ImportedBuild): void {
    this.db
      .prepare('UPDATE builds SET name = ?, data_json = ? WHERE id = ?')
      .run(build.name, JSON.stringify(build), id)
  }

  setActive(id: number): void {
    const row = this.row(id)
    if (!row) return
    this.db.exec('BEGIN')
    this.db.prepare('UPDATE builds SET active = 0 WHERE role = ?').run(row.role)
    this.db.prepare('UPDATE builds SET active = 1 WHERE id = ?').run(id)
    this.db.exec('COMMIT')
  }

  remove(id: number): void {
    this.db.prepare('DELETE FROM builds WHERE id = ?').run(id)
  }

  rename(id: number, name: string): void {
    const build = this.get(id)
    if (!build || !name.trim()) return
    build.name = name.trim()
    this.db
      .prepare('UPDATE builds SET name = ?, data_json = ? WHERE id = ?')
      .run(build.name, JSON.stringify(build), id)
  }

  getProfile(id: number): BuildProfile | undefined {
    const row = this.row(id)
    return row?.profile_json ? (JSON.parse(row.profile_json) as BuildProfile) : undefined
  }

  saveProfile(id: number, profile: BuildProfile | undefined): void {
    this.db
      .prepare('UPDATE builds SET profile_json = ? WHERE id = ?')
      .run(profile ? JSON.stringify(profile) : null, id)
  }

  private row(id: number): Row | undefined {
    return this.db.prepare('SELECT * FROM builds WHERE id = ?').get(id) as unknown as Row | undefined
  }
}

function toInfo(row: Row): SavedBuildInfo {
  const build = JSON.parse(row.data_json) as ImportedBuild
  return {
    ...summarize(build),
    id: row.id,
    role: row.role,
    active: row.active === 1,
    importedAt: row.imported_at,
    warnings: build.warnings,
    hasPobXml: !!build.pobXml,
    statsRecalculatedAt: build.statsRecalculatedAt
  }
}
