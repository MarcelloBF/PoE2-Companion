/**
 * Resultado do agente de upgrade: slots avaliados, buscas feitas e os 5 itens
 * mais baratos com o que ganho/perco e como fica o painel de status.
 * Os botões só abrem o site de trade ou copiam a mensagem: o app NUNCA compra nem envia nada.
 */
import { useState } from 'react'
import { slotLabel } from '../../shared/build'
import { formatCurrency } from '../../shared/format'
import type { StatChange, UpgradeCandidate, UpgradeResult } from '../../shared/upgrade'
import { SourceTag } from './BuildStatus'

export function UpgradeResultView({ result }: { result: UpgradeResult }): React.JSX.Element {
  return (
    <div className="space-y-4">
      <section className="panel text-sm">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="font-display text-lg text-poe-gold">{result.needLabel}</h3>
          <span className="text-xs text-poe-muted">
            {result.searchesUsed} de {result.maxSearches} buscas usadas ·{' '}
            {new Date(result.createdAt).toLocaleString('pt-BR')}
          </span>
        </div>
        {result.error && <p className="mt-2 text-red-400">{result.error}</p>}
        {result.notes.length > 0 && (
          <ul className="mt-2 space-y-1 text-xs text-amber-300">
            {result.notes.map((n) => (
              <li key={n}>• {n}</li>
            ))}
          </ul>
        )}
      </section>

      {result.slots.length > 0 && <SlotRanking result={result} />}
      {result.attempts.length > 0 && <Attempts result={result} />}

      {result.candidates.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-poe-gold">
              {result.candidates.length} mais baratos em {slotLabel(result.slot?.slot ?? '')}
            </h3>
            {result.tradeUrl && (
              <button className="btn" onClick={() => void window.api.openExternal(result.tradeUrl!)}>
                Abrir a busca no site de trade
              </button>
            )}
          </div>
          {result.candidates.map((c, i) => (
            <CandidateCard key={`${c.name}-${i}`} candidate={c} rank={i + 1} />
          ))}
        </section>
      )}
    </div>
  )
}

function SlotRanking({ result }: { result: UpgradeResult }) {
  const used = new Set(result.attempts.map((a) => a.slot))
  return (
    <section className="panel text-sm">
      <h4 className="mb-2 text-poe-gold">Slots, do menor para o maior custo de troca</h4>
      <ol className="space-y-1">
        {result.slots.map((s) => (
          <li key={s.slot} className={used.has(s.slot) ? 'text-poe-text' : 'text-poe-muted'}>
            <span className="inline-block w-24 font-medium">{slotLabel(s.slot)}</span>
            <span className="inline-block w-16 text-xs">custo {s.cost.toLocaleString('pt-BR')}</span>
            <span>{s.reasoning}</span>
            {used.has(s.slot) && <span className="ml-2 text-xs text-poe-gold">(buscado)</span>}
            {s.keep.some((k) => k.reason) && (
              <div className="ml-24 text-xs text-amber-300">
                {s.keep
                  .filter((k) => k.reason)
                  .map((k) => `${k.label}: ${k.reason}`)
                  .join(' · ')}
              </div>
            )}
          </li>
        ))}
      </ol>
    </section>
  )
}

function Attempts({ result }: { result: UpgradeResult }) {
  return (
    <section className="panel text-sm">
      <h4 className="mb-2 text-poe-gold">Buscas feitas no trade</h4>
      <ol className="space-y-2">
        {result.attempts.map((a, i) => (
          <li key={i}>
            <div>
              <span className="font-medium">
                {i + 1}. {slotLabel(a.slot)}
              </span>{' '}
              <span className={a.total > 0 ? 'text-green-400' : 'text-red-400'}>— {a.total} anúncio(s)</span>
              {a.tradeUrl && (
                <button
                  className="ml-2 text-xs text-poe-muted underline hover:text-poe-gold"
                  onClick={() => void window.api.openExternal(a.tradeUrl!)}
                >
                  ver no site
                </button>
              )}
            </div>
            {a.relaxed.length > 0 && (
              <div className="text-xs text-amber-300">Relaxado: {a.relaxed.join('; ')}</div>
            )}
            <div className="text-xs text-poe-muted">{a.filters.map((f) => f.label).join(' · ')}</div>
          </li>
        ))}
      </ol>
    </section>
  )
}

function CandidateCard({ candidate: c, rank }: { candidate: UpgradeCandidate; rank: number }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    if (!c.price.whisper) return
    await window.api.copyText(c.price.whisper)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }
  return (
    <article className="panel text-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <span className="mr-2 text-poe-muted">#{rank}</span>
          <span className="font-medium text-poe-text">{c.name}</span>
          {c.name !== c.baseType && <span className="text-poe-muted"> · {c.baseType}</span>}
        </div>
        <div>
          <span className="text-poe-gold">{formatCurrency(c.price.exalted ?? NaN, 'exalted')}</span>
          <span className="text-poe-muted"> · {formatCurrency(c.price.divine ?? NaN, 'divine')}</span>
          <span className="ml-2 text-xs text-poe-muted">
            ({c.price.amount} {c.price.currencyName})
          </span>
        </div>
      </div>

      <div className="mt-3 grid gap-4 md:grid-cols-3">
        <div>
          <h5 className="mb-1 text-xs uppercase text-poe-muted">Mods</h5>
          <ul className="space-y-0.5">
            {c.mods.map((m, i) => (
              <li key={i} className="text-sky-200">
                {m}
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h5 className="mb-1 text-xs uppercase text-poe-muted">Comparado com o seu item</h5>
          <ul className="space-y-0.5">
            {c.gained.map((m, i) => (
              <li key={`g${i}`} className="text-green-400">
                + {m}
              </li>
            ))}
            {c.lost.map((m, i) => (
              <li key={`l${i}`} className="text-red-400">
                − {m}
              </li>
            ))}
            {c.gained.length + c.lost.length === 0 && <li className="text-poe-muted">Sem diferença</li>}
          </ul>
        </div>
        <div>
          <h5 className="mb-1 flex items-center gap-2 text-xs uppercase text-poe-muted">
            Painel com o item <SourceTag source={c.statsSource} />
          </h5>
          <StatTable stats={c.stats} />
          {c.pobError && <p className="mt-1 text-xs text-red-400">PoB: {c.pobError}</p>}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        {c.price.whisper && (
          <button className="btn" onClick={() => void copy()}>
            {copied ? 'Copiado ✓' : 'Copiar mensagem de compra'}
          </button>
        )}
        <span className="self-center text-xs text-poe-muted">
          Cole a mensagem no chat do jogo você mesmo. O app não envia nada.
        </span>
      </div>
    </article>
  )
}

function StatTable({ stats }: { stats: StatChange[] }) {
  if (stats.length === 0) return <p className="text-poe-muted">Nada muda nos stats do painel.</p>
  const fmt = (v: number | undefined, unit?: string) =>
    v === undefined ? '—' : `${v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}${unit ?? ''}`
  return (
    <table className="w-full text-xs">
      <tbody>
        {stats.map((s) => {
          const diff = (s.after ?? 0) - (s.before ?? 0)
          return (
            <tr key={s.key}>
              <td className="pr-2 text-poe-muted">{s.label}</td>
              <td className="text-right">{fmt(s.before, s.unit)}</td>
              <td className="px-1 text-poe-muted">→</td>
              <td className="text-right">{fmt(s.after, s.unit)}</td>
              <td className={`pl-2 text-right ${diff >= 0 ? 'text-green-400' : 'text-red-400'}`}>
                {diff >= 0 ? '+' : ''}
                {fmt(diff, s.unit)}
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}
