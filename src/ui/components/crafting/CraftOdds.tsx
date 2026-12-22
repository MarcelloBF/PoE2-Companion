/**
 * Calculadora de passo: cada currency (e omen) que dá para usar AGORA no item,
 * com chance de acerto, de "estragar", tentativas e custo esperados.
 */
import { useState } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import type { OddsRow } from '../../../shared/crafting'
import { chance, exCost, num } from './craftUi'

interface Props {
  rows?: OddsRow[]
  exaltedPerDivine?: number
  loading: boolean
  error?: string
  hasTargets: boolean
}

export function CraftOdds({ rows, exaltedPerDivine, loading, error, hasTargets }: Props): React.JSX.Element {
  const [open, setOpen] = useState<string>()
  const [showAll, setShowAll] = useState(false)
  if (!hasTargets) return <p className="text-sm text-poe-muted">Defina um objetivo para ver as chances.</p>
  if (loading) return <p className="text-sm text-poe-muted">Calculando…</p>
  if (error) return <p className="text-sm text-poe-bad">{error}</p>
  if (!rows?.length) return <p className="text-sm text-poe-muted">Nenhuma currency serve neste item agora.</p>
  const useful = rows.filter((r) => r.pHit > 0)
  const list = showAll ? rows : useful.slice(0, 12)
  return (
    <div className="space-y-2">
      <table className="w-full text-sm">
        <thead className="text-left text-xs text-poe-muted">
          <tr>
            <th className="py-1 font-normal">Currency</th>
            <th className="font-normal" title="Chance de vir um dos mods que você quer">
              Acerta o mod
            </th>
            <th
              className="font-normal"
              title="Quando vem o mod certo, a chance de ele vir forte o bastante (no tier pedido)"
            >
              Vem forte
            </th>
            <th className="font-normal" title="Perder um mod desejado ou ficar sem espaço para o que falta">
              Risco
            </th>
            <th className="font-normal" title="Quantas vezes, em média, até acertar">
              Tentativas
            </th>
            <th className="font-normal">Custo esperado</th>
          </tr>
        </thead>
        <tbody>
          {list.map((r) => {
            const key = [r.currency, ...r.omens].join('+')
            const isOpen = open === key
            return (
              <FragmentRow key={key}>
                <tr
                  className="cursor-pointer border-t border-poe-border/50"
                  onClick={() => setOpen(isOpen ? undefined : key)}
                >
                  <td className="py-1.5">
                    <span className="inline-flex items-center gap-1">
                      {isOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                      {r.currency}
                      {r.omens.map((o) => (
                        <span key={o} className="chip text-[10px]">
                          + {o.replace('Omen of ', 'Omen ')}
                        </span>
                      ))}
                    </span>
                  </td>
                  <td className={r.pHit > 0 ? 'text-poe-good' : 'text-poe-muted'}>
                    {chance(r.pHit)}
                    {r.sampled && <span className="text-[10px] text-poe-muted"> ~</span>}
                  </td>
                  <td>{r.pFamily > 0 ? chance(r.pTierGivenFamily) : '—'}</td>
                  <td className={r.pBrick > 0.3 ? 'text-poe-bad' : ''}>{chance(r.pBrick)}</td>
                  <td>{r.expectedTries ? num(r.expectedTries) : '—'}</td>
                  <td>
                    {r.expectedTries ? exCost(r.expectedCostExalted, exaltedPerDivine) : '—'}
                    {r.missingPrices.length > 0 && r.expectedTries && (
                      <span className="block text-[10px] text-poe-muted">
                        sem preço: {r.missingPrices.join(', ')}
                      </span>
                    )}
                  </td>
                </tr>
                {isOpen && (
                  <tr>
                    <td colSpan={6} className="pb-2 pl-5 text-xs text-poe-muted">
                      <ul className="list-disc space-y-0.5 pl-4">
                        {r.explanation.map((l, i) => (
                          <li key={i}>{l}</li>
                        ))}
                        {r.pLoseDesired > 0 && (
                          <li>Chance de tirar um mod que você queria: {chance(r.pLoseDesired)}.</li>
                        )}
                        {r.costPerTryExalted !== undefined && (
                          <li>
                            Custo por tentativa: {exCost(r.costPerTryExalted, exaltedPerDivine)} (poe.ninja).
                          </li>
                        )}
                      </ul>
                    </td>
                  </tr>
                )}
              </FragmentRow>
            )
          })}
        </tbody>
      </table>
      {rows.length > useful.length || useful.length > 12 ? (
        <button className="text-xs text-poe-gold underline" onClick={() => setShowAll(!showAll)}>
          {showAll ? 'Mostrar só as que acertam' : `Mostrar todas (${rows.length})`}
        </button>
      ) : null}
      <p className="text-xs text-poe-muted">
        Tentativas = 1 / chance. Custo = tentativas × preço da currency (e do omen) no poe.ninja. “~” = medido
        por sorteio. Clique numa linha para ver a conta.
      </p>
    </div>
  )
}

function FragmentRow({ children }: { children: React.ReactNode }): React.JSX.Element {
  return <>{children}</>
}
