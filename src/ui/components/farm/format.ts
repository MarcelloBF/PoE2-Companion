import { formatCurrency } from '../../../shared/format'

/** "1,5 Divine" ou, abaixo de 1 Divine, "120 Exalted" (quando há cotação). */
export function money(divine: number | undefined, exaltedPerDivine?: number): string {
  if (divine === undefined || !Number.isFinite(divine)) return '—'
  if (exaltedPerDivine && Math.abs(divine) < 1) return formatCurrency(divine * exaltedPerDivine, 'exalted')
  return formatCurrency(divine, 'divine')
}

export function duration(ms: number): string {
  const total = Math.floor(ms / 1000)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

export function pct(n: number | undefined): string {
  if (n === undefined) return '—'
  return `${n >= 0 ? '+' : ''}${n.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`
}

export const panel = 'panel text-sm'
export const button = 'btn'
export const primary = 'btn-primary'
