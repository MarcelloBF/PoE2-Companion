/**
 * Banco local SQLite.
 *
 * Decisão: usamos o módulo `node:sqlite`, que já vem dentro do Node.js (e do
 * Electron 45, que traz o Node 24), em vez do better-sqlite3. A API é parecida
 * (síncrona, com prepared statements), mas não exige compilar módulo nativo no
 * Windows nem recompilar a cada atualização do Electron.
 *
 * As tabelas são criadas por "migrações" numeradas: cada versão nova do app só
 * acrescenta passos ao fim da lista, e o banco guarda em `user_version` até
 * onde já foi aplicado.
 */
import { DatabaseSync } from 'node:sqlite'

const MIGRATIONS: string[] = [
  // 1: cache genérico de respostas HTTP (poe.ninja, listas do trade)
  `CREATE TABLE cache (
     key        TEXT PRIMARY KEY,
     value      TEXT NOT NULL,
     etag       TEXT,
     fetched_at INTEGER NOT NULL,
     expires_at INTEGER NOT NULL
   );`,
  // 2: histórico de price checks (usado na Fase 6, já gravado desde a Fase 1)
  `CREATE TABLE price_history (
     id           INTEGER PRIMARY KEY AUTOINCREMENT,
     checked_at   INTEGER NOT NULL,
     league       TEXT NOT NULL,
     item_name    TEXT NOT NULL,
     base_type    TEXT NOT NULL,
     rarity       TEXT NOT NULL,
     source       TEXT NOT NULL,
     value_divine REAL,
     value_exalted REAL,
     details_json TEXT
   );
   CREATE INDEX idx_price_history_item ON price_history(item_name, base_type);`,
  // 3: builds importadas (Fase 2). data_json = ImportedBuild; profile_json = BuildProfile editável.
  `CREATE TABLE builds (
     id           INTEGER PRIMARY KEY AUTOINCREMENT,
     role         TEXT NOT NULL CHECK (role IN ('reference', 'character')),
     name         TEXT NOT NULL,
     active       INTEGER NOT NULL DEFAULT 0,
     imported_at  INTEGER NOT NULL,
     data_json    TEXT NOT NULL,
     profile_json TEXT
   );
   CREATE INDEX idx_builds_role ON builds(role, active);`,
  // 4: histórico do agente de upgrade (Fase 3). result_json = UpgradeResult completo.
  `CREATE TABLE upgrade_history (
     id               INTEGER PRIMARY KEY AUTOINCREMENT,
     created_at       INTEGER NOT NULL,
     league           TEXT NOT NULL,
     title            TEXT NOT NULL,
     slot             TEXT,
     found            INTEGER NOT NULL,
     cheapest_exalted REAL,
     result_json      TEXT NOT NULL
   );`,
  // 5: sessões de farm (Fase 4). Cada registro guarda o preço congelado no momento.
  `CREATE TABLE farm_sessions (
     id                 INTEGER PRIMARY KEY AUTOINCREMENT,
     strategy_id        TEXT NOT NULL,
     strategy_name      TEXT NOT NULL,
     mechanic           TEXT NOT NULL,
     character          TEXT NOT NULL,
     league             TEXT NOT NULL,
     started_at         INTEGER NOT NULL,
     ended_at           INTEGER,
     active_ms          INTEGER NOT NULL DEFAULT 0,
     running_since      INTEGER,
     maps               INTEGER NOT NULL DEFAULT 0,
     status             TEXT NOT NULL CHECK (status IN ('running', 'paused', 'finished')),
     exalted_per_divine REAL
   );
   CREATE TABLE farm_entries (
     id           INTEGER PRIMARY KEY AUTOINCREMENT,
     session_id   INTEGER NOT NULL REFERENCES farm_sessions(id) ON DELETE CASCADE,
     at           INTEGER NOT NULL,
     kind         TEXT NOT NULL CHECK (kind IN ('cost', 'loot')),
     name         TEXT NOT NULL,
     quantity     REAL NOT NULL,
     unit_divine  REAL NOT NULL,
     total_divine REAL NOT NULL,
     source       TEXT NOT NULL,
     is_map       INTEGER NOT NULL DEFAULT 0
   );
   CREATE INDEX idx_farm_entries_session ON farm_entries(session_id);`,
  // 6: diário de craft (Fase 5): o que foi gasto de verdade x o esperado.
  `CREATE TABLE craft_journal (
     id                    INTEGER PRIMARY KEY AUTOINCREMENT,
     at                    INTEGER NOT NULL,
     base                  TEXT NOT NULL,
     path_title            TEXT NOT NULL,
     targets_json          TEXT NOT NULL,
     usage_json            TEXT NOT NULL,
     expected_cost_exalted REAL,
     actual_cost_exalted   REAL NOT NULL,
     success               INTEGER NOT NULL,
     data_patch            TEXT NOT NULL,
     notes                 TEXT NOT NULL DEFAULT ''
   );`,
  // 7: wishlist (Fase 6): buscas salvas, refeitas só quando o usuário pede.
  `CREATE TABLE wishlist (
     id              INTEGER PRIMARY KEY AUTOINCREMENT,
     label           TEXT NOT NULL,
     query_json      TEXT NOT NULL,
     max_amount      REAL NOT NULL,
     max_currency    TEXT NOT NULL,
     created_at      INTEGER NOT NULL,
     last_check_json TEXT
   );`
]

export type Database = DatabaseSync

export function openDatabase(path: string): Database {
  const db = new DatabaseSync(path)
  db.exec('PRAGMA journal_mode = WAL;')
  migrate(db)
  return db
}

function migrate(db: Database): void {
  const row = db.prepare('PRAGMA user_version').get() as { user_version: number }
  for (let version = row.user_version; version < MIGRATIONS.length; version++) {
    db.exec('BEGIN')
    try {
      db.exec(MIGRATIONS[version]!)
      db.exec(`PRAGMA user_version = ${version + 1}`)
      db.exec('COMMIT')
    } catch (err) {
      db.exec('ROLLBACK')
      throw err
    }
  }
}
