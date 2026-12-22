/**
 * Cache persistente (SQLite) para respostas de API.
 *
 * Regras do projeto atendidas aqui:
 *  - Preços do poe.ninja ficam em cache por no mínimo 15 minutos (regra 3).
 *  - Quando o cache vence, a nova requisição manda o ETag anterior
 *    (If-None-Match). Se o servidor responder 304, reaproveitamos o valor sem
 *    baixar tudo de novo, como o poe.ninja pede.
 *  - Se a rede falhar, devolvemos o valor antigo (marcado como "stale") em vez
 *    de quebrar o price check.
 */
import type { Database } from './db'

export interface CacheEntry<T> {
  value: T
  etag?: string
  fetchedAt: number
  expiresAt: number
}

export interface CachedResult<T> {
  value: T
  fetchedAt: number
  /** true se o valor veio do cache vencido porque a atualização falhou. */
  stale: boolean
  fromCache: boolean
}

/** O que o "fetcher" devolve: dados novos, ou "não mudou" (HTTP 304). */
export type FetchOutcome<T> = { kind: 'fresh'; value: T; etag?: string } | { kind: 'not-modified' }

export class Cache {
  constructor(
    private readonly db: Database,
    private readonly now: () => number = Date.now
  ) {}

  get<T>(key: string): CacheEntry<T> | undefined {
    const row = this.db
      .prepare('SELECT value, etag, fetched_at, expires_at FROM cache WHERE key = ?')
      .get(key) as { value: string; etag: string | null; fetched_at: number; expires_at: number } | undefined
    if (!row) return undefined
    return {
      value: JSON.parse(row.value) as T,
      etag: row.etag ?? undefined,
      fetchedAt: row.fetched_at,
      expiresAt: row.expires_at
    }
  }

  set<T>(key: string, value: T, ttlMs: number, etag?: string): void {
    const now = this.now()
    this.db
      .prepare(
        `INSERT INTO cache (key, value, etag, fetched_at, expires_at) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, etag = excluded.etag,
           fetched_at = excluded.fetched_at, expires_at = excluded.expires_at`
      )
      .run(key, JSON.stringify(value), etag ?? null, now, now + ttlMs)
  }

  /** Renova a validade sem trocar o valor (usado quando o servidor responde 304). */
  touch(key: string, ttlMs: number): void {
    const now = this.now()
    this.db
      .prepare('UPDATE cache SET fetched_at = ?, expires_at = ? WHERE key = ?')
      .run(now, now + ttlMs, key)
  }

  /**
   * Devolve o valor do cache se ainda for válido; senão chama `fetcher`
   * (passando o ETag anterior) e guarda o resultado.
   */
  async getOrFetch<T>(
    key: string,
    ttlMs: number,
    fetcher: (etag: string | undefined) => Promise<FetchOutcome<T>>
  ): Promise<CachedResult<T>> {
    const cached = this.get<T>(key)
    if (cached && cached.expiresAt > this.now()) {
      return { value: cached.value, fetchedAt: cached.fetchedAt, stale: false, fromCache: true }
    }

    try {
      const outcome = await fetcher(cached?.etag)
      if (outcome.kind === 'not-modified') {
        if (!cached) throw new Error(`Servidor respondeu 304 para ${key}, mas não há nada em cache.`)
        this.touch(key, ttlMs)
        return { value: cached.value, fetchedAt: this.now(), stale: false, fromCache: true }
      }
      this.set(key, outcome.value, ttlMs, outcome.etag)
      return { value: outcome.value, fetchedAt: this.now(), stale: false, fromCache: false }
    } catch (err) {
      if (cached) return { value: cached.value, fetchedAt: cached.fetchedAt, stale: true, fromCache: true }
      throw err
    }
  }
}
