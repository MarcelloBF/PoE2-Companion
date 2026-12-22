/**
 * Ranking pessoal: Divine/hora médio por estratégia, personagem ou liga (tabela + barras).
 */
import { useState } from 'react'
import type { FarmOverview, RankingGroup } from '../../../shared/farm'
import { panel } from './format'

const GROUPS: Array<{ id: RankingGroup; label: string }> = [
  { id: 'strategy', label: 'Estratégia' },
  { id: 'character', label: 'Personagem' },
  { id: 'league', label: 'Liga' }
]

export function FarmRanking({ overview }: { overview: FarmOverview }): React.JSX.Element {
  const [group, setGroup] = useState<RankingGroup>('strategy')
  const rows = overview.ranking[group]
  const max = Math.max(0, ...rows.map((r) => r.divinePerHour ?? 0))
  return (
    <section className={panel}>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <h3 className="mr-2 text-poe-gold">Divine por hora (sessões finalizadas)</h3>
        {GROUPS.map((g) => (
          <button
            key={g.id}
            className={`subtab ${group === g.id ? 'subtab-active' : ''}`}
            onClick={() => setGroup(g.id)}
          >
            {g.label}
          </button>
        ))}
      </div>
      {rows.length === 0 ? (
        <p className="text-poe-muted">Finalize sessões de farm para ver o ranking.</p>
      ) : (
        <table className="w-full text-xs">
          <thead className="text-left text-poe-muted">
            <tr>
              <th className="py-1">{GROUPS.find((g) => g.id === group)?.label}</th>
              <th className="w-1/3" />
              <th className="text-right">Divine/h</th>
              <th className="text-right">Sessões</th>
              <th className="text-right">Horas</th>
              <th className="text-right">Lucro total</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const v = r.divinePerHour ?? 0
              return (
                <tr key={r.key} className="border-t border-poe-border/40">
                  <td className="py-1.5 text-poe-text">
                    {r.key}
                    {r.lowSample && (
                      <span
                        className="ml-2 text-amber-300"
                        title="Menos de 3 sessões: o número ainda não é confiável"
                      >
                        poucas sessões
                      </span>
                    )}
                  </td>
                  <td>
                    <div className="h-2 rounded bg-black/30">
                      <div
                        className={`h-2 rounded ${v >= 0 ? 'bg-poe-accent/80' : 'bg-red-500/70'} ${r.lowSample ? 'opacity-50' : ''}`}
                        style={{ width: `${max > 0 ? Math.max(2, (Math.max(0, v) / max) * 100) : 2}%` }}
                      />
                    </div>
                  </td>
                  <td className="text-right text-poe-gold">
                    {r.divinePerHour?.toLocaleString('pt-BR', { maximumFractionDigits: 2 }) ?? '—'}
                  </td>
                  <td className="text-right">{r.sessions}</td>
                  <td className="text-right">
                    {r.hours.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}
                  </td>
                  <td className="text-right">
                    {r.netDivine.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} Divine
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
      <p className="mt-3 text-xs text-poe-muted">
        Divine/hora = lucro líquido total ÷ horas totais (sem as pausas). Os preços de cada registro ficam
        congelados no momento em que foram anotados.
      </p>
    </section>
  )
}
