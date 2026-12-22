/**
 * Mercado agora (poe.ninja, pelo cache): mecânicas que estão pagando, em alta/em queda,
 * top por categoria e avisos de câmbio (só aviso: a troca é manual).
 */
import { useState } from 'react'
import type { MarketItem, MarketOverview } from '../../../shared/farm'
import { button, money, panel, pct } from './format'

export function FarmMarket({
  market,
  loading,
  load
}: {
  market: MarketOverview
  loading: boolean
  load: () => Promise<void>
}): React.JSX.Element {
  const [category, setCategory] = useState('Currency')
  const ex = market.exaltedPerDivine
  const labels = Object.fromEntries(market.categories.map((c) => [c.type, c.label]))
  const cat = market.categories.find((c) => c.type === category) ?? market.categories[0]
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 text-xs text-poe-muted">
        <span>
          Liga {market.league} · {new Date(market.fetchedAt).toLocaleTimeString('pt-BR')}
          {ex && ` · 1 Divine = ${Math.round(ex)} Exalted`}
        </span>
        {market.stale && (
          <span className="text-amber-300">Sem conexão: parte dos preços é do cache antigo.</span>
        )}
        <button className={button} disabled={loading} onClick={() => void load()}>
          Atualizar (usa o cache)
        </button>
      </div>
      {market.errors.length > 0 && (
        <p className="text-xs text-amber-300">Não carregou: {market.errors.join(' · ')}</p>
      )}

      <section className={panel}>
        <h3 className="mb-2 text-poe-gold">Mecânicas que estão pagando</h3>
        <p className="mb-2 text-xs text-poe-muted">
          Soma do valor dos 5 itens mais caros de cada mecânica e a variação média de 7 dias (ponderada pelo
          volume). O mapeamento item → mecânica fica em mechanics.json (aba Estratégias).
        </p>
        <table className="w-full text-xs">
          <thead className="text-left text-poe-muted">
            <tr>
              <th className="py-1">Mecânica</th>
              <th className="text-right">Itens</th>
              <th className="text-right">Top 5 somados</th>
              <th className="text-right">7 dias</th>
              <th className="pl-3">Mais valiosos</th>
            </tr>
          </thead>
          <tbody>
            {market.mechanics.map((m) => (
              <tr key={m.mechanic} className="border-t border-poe-border/40">
                <td className="py-1 text-poe-text">{m.mechanic}</td>
                <td className="text-right">{m.items}</td>
                <td className="text-right text-poe-gold">{money(m.topValueDivine, ex)}</td>
                <td className={`text-right ${(m.avgChange7d ?? 0) >= 0 ? 'text-green-400' : 'text-red-400'}`}>
                  {pct(m.avgChange7d)}
                </td>
                <td className="pl-3 text-poe-muted">
                  {m.best
                    .slice(0, 3)
                    .map((i) => `${i.name} (${money(i.valueDivine, ex)})`)
                    .join(', ')}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <ItemTable title="Em alta (7 dias)" items={market.risers} ex={ex} labels={labels} />
        <ItemTable title="Em queda (7 dias)" items={market.fallers} ex={ex} labels={labels} />
      </div>

      <section className={panel}>
        <div className="mb-2 flex items-center gap-3">
          <h3 className="text-poe-gold">Mais valiosos por categoria</h3>
          <select className="input w-64" value={cat?.type} onChange={(e) => setCategory(e.target.value)}>
            {market.categories.map((c) => (
              <option key={c.type} value={c.type}>
                {c.label}
              </option>
            ))}
          </select>
        </div>
        {cat && <ItemRows items={cat.top} ex={ex} labels={labels} />}
      </section>

      <section className={panel}>
        <h3 className="mb-1 text-poe-gold">Currency Exchange: conversões fora da média</h3>
        <p className="mb-2 text-xs text-amber-300">
          Estimativa com os dados do poe.ninja. O app nunca troca nada: se quiser, faça a troca você mesmo no
          jogo.
        </p>
        {market.opportunities.length === 0 ? (
          <p className="text-xs text-poe-muted">Nada fora da média agora.</p>
        ) : (
          <ul className="space-y-2 text-xs">
            {market.opportunities.slice(0, 12).map((o) => (
              <li key={`${o.itemId}-${o.kind}`}>
                <span className="text-poe-text">{o.name}</span>{' '}
                <span className={o.deviation >= 0 ? 'text-green-400' : 'text-red-400'}>
                  {pct(o.deviation)}
                </span>{' '}
                <span className="text-poe-muted">
                  ({o.kind === 'pair-mismatch' ? 'par de troca' : 'vs. média de 7 dias'})
                </span>
                <div className="text-poe-muted">{o.explanation}</div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

function ItemTable({
  title,
  items,
  ex,
  labels
}: {
  title: string
  items: MarketItem[]
  ex?: number
  labels: Record<string, string>
}) {
  return (
    <section className={panel}>
      <h3 className="mb-2 text-poe-gold">{title}</h3>
      <ItemRows items={items} ex={ex} labels={labels} />
    </section>
  )
}

function ItemRows({
  items,
  ex,
  labels
}: {
  items: MarketItem[]
  ex?: number
  labels: Record<string, string>
}) {
  if (items.length === 0) return <p className="text-xs text-poe-muted">Nada aqui.</p>
  return (
    <table className="w-full text-xs">
      <tbody>
        {items.map((i) => (
          <tr key={`${i.category}-${i.id}`} className="border-t border-poe-border/40">
            <td className="py-1 text-poe-text">{i.name}</td>
            <td className="text-poe-muted">{i.mechanic ?? labels[i.category] ?? i.category}</td>
            <td className="text-right text-poe-gold">{money(i.valueDivine, ex)}</td>
            <td className={`text-right ${(i.change7d ?? 0) >= 0 ? 'text-green-400' : 'text-red-400'}`}>
              {pct(i.change7d)}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
