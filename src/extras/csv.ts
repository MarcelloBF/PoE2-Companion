/** Exportação para CSV no formato que o Excel em português abre direto (; e vírgula decimal). */
import type { CraftJournalEntry } from '../shared/crafting'
import type { SessionSummary } from '../shared/farm'

export type CsvCell = string | number | boolean | undefined | null

export function toCsv(headers: string[], rows: CsvCell[][]): string {
  const cell = (v: CsvCell): string => {
    if (v === undefined || v === null) return ''
    let s: string
    if (typeof v === 'number')
      s = Number.isFinite(v) ? String(Math.round(v * 100) / 100).replace('.', ',') : ''
    else if (typeof v === 'boolean') s = v ? 'sim' : 'não'
    else s = v
    return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const lines = [headers, ...rows].map((r) => r.map(cell).join(';'))
  return '\uFEFF' + lines.join('\r\n') + '\r\n'
}

function dateTime(ms: number): string {
  const d = new Date(ms)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

const STATUS: Record<string, string> = { running: 'rodando', paused: 'pausada', finished: 'finalizada' }

export function farmSessionsCsv(sessions: SessionSummary[]): string {
  return toCsv(
    [
      'Início',
      'Estratégia',
      'Mecânica',
      'Personagem',
      'Liga',
      'Status',
      'Minutos',
      'Mapas',
      'Loot (Div)',
      'Custo (Div)',
      'Lucro (Div)',
      'Div/hora',
      'Lucro/mapa (Div)',
      'Melhor drop'
    ],
    sessions.map((s) => {
      const top = s.topDrops[0]
      return [
        dateTime(s.session.startedAt),
        s.session.strategyName,
        s.session.mechanic,
        s.session.character,
        s.session.league,
        STATUS[s.session.status] ?? s.session.status,
        Math.round(s.elapsedMs / 60_000),
        s.session.maps,
        s.lootDivine,
        s.costDivine,
        s.netDivine,
        s.divinePerHour,
        s.profitPerMap,
        top ? `${top.name} x${top.quantity}` : ''
      ]
    })
  )
}

export function craftJournalCsv(entries: CraftJournalEntry[]): string {
  return toCsv(
    [
      'Data',
      'Base',
      'Caminho',
      'Sucesso',
      'Custo esperado (Ex)',
      'Custo real (Ex)',
      'Real/esperado',
      'Currency usada',
      'Patch dos dados',
      'Notas'
    ],
    entries.map((e) => [
      dateTime(e.at),
      e.base,
      e.pathTitle,
      e.success,
      e.expectedCostExalted,
      e.actualCostExalted,
      e.expectedCostExalted ? e.actualCostExalted / e.expectedCostExalted : undefined,
      Object.entries(e.usage)
        .map(([k, n]) => `${k} x${n}`)
        .join(', '),
      e.dataPatch,
      e.notes
    ])
  )
}
