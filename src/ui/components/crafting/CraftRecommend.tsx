/**
 * "O que eu devo craftar?": por slot, os mods que a build mais quer, o melhor caminho
 * e o ganho por Divine. O ganho é estimativa aproximada (regra 9), não Path of Building.
 */
import { useState } from 'react'
import { Hammer, ShoppingCart, Sparkles } from 'lucide-react'
import type { CraftItem, CraftRecommendationView, CraftTarget } from '../../../shared/crafting'
import { slotLabel } from '../../../shared/build'
import { chance, exCost, num } from './craftUi'

interface Props {
  onCraft: (item: CraftItem, targets: CraftTarget[]) => void
  onOpenUpgrade: () => void
}

export function CraftRecommend({ onCraft, onOpenUpgrade }: Props): React.JSX.Element {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string>()
  const [recs, setRecs] = useState<CraftRecommendationView[]>()
  const [perDivine, setPerDivine] = useState<number>()

  const run = async () => {
    setLoading(true)
    setError(undefined)
    const r = await window.api.craftingRecommend()
    setLoading(false)
    if (r.error) setError(r.error)
    setRecs(r.recommendations)
    setPerDivine(r.exaltedPerDivine)
  }

  return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn-primary" onClick={() => void run()} disabled={loading}>
          <Sparkles size={14} /> {loading ? 'Calculando (simulação no worker)…' : 'Calcular recomendações'}
        </button>
        <p className="text-xs text-poe-muted">
          Usa o perfil da build de referência (aba Personagem) e os itens do seu personagem. O ganho é uma{' '}
          <b>estimativa aproximada</b> (peso do mod no perfil × qualidade do tier), não um número do Path of
          Building.
        </p>
      </div>
      {error && <p className="text-poe-bad">{error}</p>}
      {recs?.length === 0 && <p className="text-poe-muted">Nenhum slot com mods da build nesta base.</p>}
      {recs?.map((r) => {
        const best = r.options[0]
        return (
          <section key={r.slot} className="panel space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="flex-1 font-display text-base text-poe-gold">
                {slotLabel(r.slot)} · {r.base}{' '}
                <span className="text-xs text-poe-muted">(nível {r.itemLevel})</span>
              </h3>
              <span className="chip text-[11px]" title="estimativa aproximada (regra 9)">
                Ganho {num(r.gainPoints, 2)} pts · {r.gainSource}
              </span>
            </div>
            <p>
              Craftar:{' '}
              {r.targets.map((t, i) => (
                <span key={t.family}>
                  {i > 0 && ' + '}
                  <b>{t.label}</b> (T{t.maxTier} ou melhor)
                </span>
              ))}
            </p>
            {r.currentNote && <p className="text-xs text-poe-muted">Item atual: {r.currentNote}</p>}
            <table className="w-full text-xs">
              <thead className="text-left text-poe-muted">
                <tr>
                  <th className="py-1 font-normal">Caminho</th>
                  <th className="font-normal">Sucesso</th>
                  <th className="font-normal">Custo médio</th>
                  <th className="font-normal">Ganho / Divine</th>
                </tr>
              </thead>
              <tbody>
                {r.options.map((o) => (
                  <tr
                    key={o.path.id}
                    className={`border-t border-poe-border/40 ${o === best ? 'text-poe-gold-bright' : ''}`}
                  >
                    <td className="py-1">{o.path.title}</td>
                    <td>{chance(o.sim.successRate)}</td>
                    <td>
                      {exCost(o.sim.meanCost, perDivine)}
                      {o.sim.missingPrices.length > 0 && (
                        <span className="text-poe-muted"> (falta preço)</span>
                      )}
                    </td>
                    <td>{o.gainPerDivine > 0 ? num(o.gainPerDivine, 2) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="flex gap-2">
              <button
                className="btn-primary"
                onClick={() =>
                  onCraft(
                    { base: r.base, itemLevel: r.itemLevel, rarity: 'normal', mods: [] },
                    r.targets.map(({ family, maxTier, required }) => ({ family, maxTier, required }))
                  )
                }
              >
                <Hammer size={14} /> Craftar isto
              </button>
              <button className="btn" onClick={onOpenUpgrade}>
                <ShoppingCart size={14} /> Ver comprar pronto
              </button>
            </div>
          </section>
        )
      })}
    </div>
  )
}
