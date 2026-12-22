/**
 * Ranking pessoal: Divine/hora por estratégia, personagem ou liga, só com sessões finalizadas.
 * A média é o lucro líquido total dividido pelas horas totais (sessões longas pesam mais).
 */
import type { RankingGroup, RankingRow, SessionSummary } from '../shared/farm'

/** Menos que isto: avisar que há poucas sessões para confiar no número. */
export const MIN_SESSIONS = 3

export function rankSessions(
  summaries: SessionSummary[],
  group: RankingGroup,
  minSessions = MIN_SESSIONS
): RankingRow[] {
  const keyOf = (s: SessionSummary) =>
    group === 'strategy'
      ? s.session.strategyName
      : group === 'character'
        ? s.session.character
        : s.session.league
  const rows = new Map<string, { sessions: number; ms: number; net: number }>()
  for (const s of summaries) {
    if (s.session.status !== 'finished') continue
    const key = keyOf(s) || '—'
    const r = rows.get(key) ?? { sessions: 0, ms: 0, net: 0 }
    r.sessions++
    r.ms += s.elapsedMs
    r.net += s.netDivine
    rows.set(key, r)
  }
  return [...rows.entries()]
    .map(([key, r]) => {
      const hours = r.ms / 3_600_000
      return {
        key,
        sessions: r.sessions,
        hours,
        netDivine: r.net,
        divinePerHour: hours > 0 ? r.net / hours : undefined,
        lowSample: r.sessions < minSessions
      }
    })
    .sort((a, b) => (b.divinePerHour ?? -Infinity) - (a.divinePerHour ?? -Infinity))
}
