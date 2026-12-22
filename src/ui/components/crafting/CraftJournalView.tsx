/**
 * Diário de craft: o que você gastou de verdade x o esperado pela simulação.
 */
import { useEffect, useState } from 'react'
import { Trash2 } from 'lucide-react'
import type { CraftJournalEntry, CraftJournalSummary } from '../../../shared/crafting'
import { chance, exCost, num } from './craftUi'
import { CsvExportButton } from '../extras/ExtrasParts'

export function CraftJournalView(): React.JSX.Element {
  const [data, setData] = useState<{ entries: CraftJournalEntry[]; summary: CraftJournalSummary }>()
  const load = () => void window.api.craftingJournal().then(setData)
  useEffect(load, [])
  if (!data) return <p className="text-sm text-poe-muted">Carregando…</p>
  const { entries, summary } = data
  return (
    <div className="space-y-3 text-sm">
      <section className="panel grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div>
          <div className="text-[11px] uppercase text-poe-muted">Crafts</div>
          <div className="font-medium">{summary.count}</div>
        </div>
        <div>
          <div className="text-[11px] uppercase text-poe-muted">Deram certo</div>
          <div className="font-medium">{chance(summary.successRate)}</div>
        </div>
        <div>
          <div className="text-[11px] uppercase text-poe-muted">Real / esperado</div>
          <div className="font-medium">
            {exCost(summary.actualTotal)} / {exCost(summary.expectedTotal)}
            {summary.ratio !== undefined && (
              <span className="text-poe-muted"> ({num(summary.ratio, 2)}×)</span>
            )}
          </div>
        </div>
        <p className="col-span-2 text-xs text-poe-muted sm:col-span-4">{summary.advice}</p>
        {entries.length > 0 && (
          <div className="col-span-2 sm:col-span-4">
            <CsvExportButton which="craft" />
          </div>
        )}
      </section>
      {entries.length === 0 ? (
        <p className="text-poe-muted">
          Nada registrado. Depois de craftar no jogo, use “Registrar no diário” no caminho que você seguiu.
        </p>
      ) : (
        <table className="w-full text-xs">
          <thead className="text-left text-poe-muted">
            <tr>
              <th className="py-1 font-normal">Quando</th>
              <th className="font-normal">Base / caminho</th>
              <th className="font-normal">Usado</th>
              <th className="font-normal">Real</th>
              <th className="font-normal">Esperado</th>
              <th className="font-normal">Resultado</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {entries.map((e) => (
              <tr key={e.id} className="border-t border-poe-border/40 align-top">
                <td className="py-1">{new Date(e.at).toLocaleString('pt-BR')}</td>
                <td>
                  {e.base}
                  <div className="text-poe-muted">{e.pathTitle}</div>
                  {e.notes && <div className="text-poe-muted">{e.notes}</div>}
                </td>
                <td>
                  {Object.entries(e.usage)
                    .map(([k, v]) => `${num(v)}× ${k}`)
                    .join(', ') || '—'}
                </td>
                <td>{exCost(e.actualCostExalted)}</td>
                <td>{exCost(e.expectedCostExalted)}</td>
                <td className={e.success ? 'text-poe-good' : 'text-poe-bad'}>
                  {e.success ? 'Deu certo' : 'Não deu'}
                </td>
                <td>
                  <button
                    className="text-poe-muted hover:text-poe-bad"
                    onClick={() => void window.api.craftingJournalRemove(e.id).then(load)}
                  >
                    <Trash2 size={13} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="text-xs text-poe-muted">
        Dados do patch registrados em cada linha:{' '}
        {[...new Set(entries.map((e) => e.dataPatch))].join(', ') || '—'}.
      </p>
    </div>
  )
}
