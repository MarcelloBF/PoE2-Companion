/**
 * Sessão de farm: tempo com pausa e resumo (lucro, custo, Divine/hora, por mapa, top drops).
 *
 * Os preços de cada registro ficam congelados (totalDivine gravado na hora): o
 * histórico não muda quando o mercado muda.
 */
import type { FarmEntry, FarmSession, SessionSummary } from '../shared/farm'

/** Tempo ativo (sem as pausas). */
export function elapsedMs(session: FarmSession, now: number): number {
  return session.activeMs + (session.runningSince !== undefined ? Math.max(0, now - session.runningSince) : 0)
}

export function pauseSession(session: FarmSession, now: number): FarmSession {
  if (session.status !== 'running') return session
  return { ...session, activeMs: elapsedMs(session, now), runningSince: undefined, status: 'paused' }
}

export function resumeSession(session: FarmSession, now: number): FarmSession {
  if (session.status !== 'paused') return session
  return { ...session, runningSince: now, status: 'running' }
}

export function finishSession(session: FarmSession, now: number): FarmSession {
  if (session.status === 'finished') return session
  return {
    ...session,
    activeMs: elapsedMs(session, now),
    runningSince: undefined,
    status: 'finished',
    endedAt: now
  }
}

export function summarizeSession(session: FarmSession, entries: FarmEntry[], now: number): SessionSummary {
  const elapsed = elapsedMs(session, now)
  let loot = 0
  let cost = 0
  const drops = new Map<string, { name: string; quantity: number; totalDivine: number }>()
  for (const e of entries) {
    if (e.kind === 'cost') {
      cost += e.totalDivine
      continue
    }
    loot += e.totalDivine
    const key = e.name.toLowerCase()
    const d = drops.get(key) ?? { name: e.name, quantity: 0, totalDivine: 0 }
    d.quantity += e.quantity
    d.totalDivine += e.totalDivine
    drops.set(key, d)
  }
  const net = loot - cost
  const hours = elapsed / 3_600_000
  return {
    session,
    elapsedMs: elapsed,
    lootDivine: loot,
    costDivine: cost,
    netDivine: net,
    divinePerHour: hours > 0 ? net / hours : undefined,
    profitPerMap: session.maps > 0 ? net / session.maps : undefined,
    topDrops: [...drops.values()].sort((a, b) => b.totalDivine - a.totalDivine).slice(0, 5),
    entries
  }
}
