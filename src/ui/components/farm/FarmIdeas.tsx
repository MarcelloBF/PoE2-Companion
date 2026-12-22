/**
 * Ideias do mercado: para cada mecânica, o que custa para rodar e o que está valendo
 * dropar hoje (poe.ninja), a tendência da semana e o seu retorno real, se houver.
 * "Criar estratégia" abre o editor preenchido; nada é salvo sem você confirmar.
 */
import { useState } from 'react'
import type { FarmOverview, FarmStrategy, MarketOverview, MechanicSummary } from '../../../shared/farm'
import { strategyFromIdea } from '../../../shared/farmIdeas'
import { button, money, panel, pct } from './format'

export function FarmIdeas({
  market,
  overview,
  onCreate
}: {
  market: MarketOverview
  overview: FarmOverview
  onCreate: (draft: FarmStrategy) => void
}): React.JSX.Element {
  const ideas = market.mechanics.filter((m) => m.drops.length > 0)
  return (
    <div className="space-y-4">
      <p className="text-xs text-poe-muted">
        Ideias montadas com os preços de hoje do poe.ninja (liga {market.league}). Elas mostram o que está
        valendo, <b>não</b> quanto dropa por mapa: isso só as suas sessões mostram. O que conta como "custo
        para rodar" vem do mechanics.json (editável na aba Estratégias).
      </p>
      <div className="grid gap-4 lg:grid-cols-2">
        {ideas.map((idea) => (
          <IdeaCard key={idea.mechanic} idea={idea} market={market} overview={overview} onCreate={onCreate} />
        ))}
      </div>
    </div>
  )
}

function IdeaCard({
  idea,
  market,
  overview,
  onCreate
}: {
  idea: MechanicSummary
  market: MarketOverview
  overview: FarmOverview
  onCreate: (draft: FarmStrategy) => void
}) {
  const ex = market.exaltedPerDivine
  const [chosen, setChosen] = useState<string[]>([])
  const toggle = (name: string) =>
    setChosen((c) => (c.includes(name) ? c.filter((n) => n !== name) : [...c, name]))
  const drops = idea.drops.slice(0, 6)
  const dropsValue = drops.slice(0, 5).reduce((s, d) => s + d.valueDivine, 0)
  const rising = drops.filter((d) => (d.change7d ?? 0) > 0).length
  // Seu retorno real com estratégias desta mecânica (se houver sessões).
  const mine = overview.strategies.filter((c) => c.strategy.mechanic === idea.mechanic && c.history)

  return (
    <article className={panel}>
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="font-display text-lg text-poe-gold">{idea.mechanic}</h3>
        <span className={`text-xs ${(idea.avgChange7d ?? 0) >= 0 ? 'text-green-400' : 'text-red-400'}`}>
          {pct(idea.avgChange7d)} na semana
        </span>
      </div>
      <p className="mt-1 text-xs text-poe-muted">
        5 drops mais caros somam <span className="text-poe-gold">{money(dropsValue, ex)}</span> · {rising} de{' '}
        {drops.length} subiram nos últimos 7 dias
      </p>

      <h4 className="mt-3 text-xs uppercase text-poe-muted">Vale dropar (hoje)</h4>
      <ul className="mt-1 space-y-0.5 text-xs">
        {drops.map((d) => (
          <li key={d.id} className="flex justify-between gap-2">
            <span className="truncate">{d.name}</span>
            <span className="shrink-0">
              <span className="text-poe-gold">{money(d.valueDivine, ex)}</span>{' '}
              <span className={(d.change7d ?? 0) >= 0 ? 'text-green-400' : 'text-red-400'}>
                {pct(d.change7d)}
              </span>
            </span>
          </li>
        ))}
      </ul>

      <h4 className="mt-3 text-xs uppercase text-poe-muted">Custo para rodar</h4>
      {idea.entries.length === 0 ? (
        <p className="text-xs text-poe-muted">Nenhum item de entrada no mechanics.json: só a waystone.</p>
      ) : (
        <ul className="mt-1 space-y-0.5 text-xs">
          {idea.entries.slice(0, 6).map((e) => (
            <li key={e.id}>
              <label className="flex cursor-pointer justify-between gap-2">
                <span>
                  <input
                    type="checkbox"
                    className="mr-2 align-middle"
                    checked={chosen.includes(e.name)}
                    onChange={() => toggle(e.name)}
                  />
                  {e.name}
                </span>
                <span className="shrink-0">{money(e.valueDivine, ex)}</span>
              </label>
            </li>
          ))}
        </ul>
      )}

      <h4 className="mt-3 text-xs uppercase text-poe-muted">Seu retorno real</h4>
      {mine.length === 0 ? (
        <p className="text-xs text-poe-muted">Sem sessões finalizadas com esta mecânica.</p>
      ) : (
        <ul className="text-xs">
          {mine.map((c) => (
            <li key={c.strategy.id}>
              {c.strategy.name}:{' '}
              <span className="text-poe-gold">
                {c.history!.divinePerHour?.toLocaleString('pt-BR', { maximumFractionDigits: 2 }) ?? '—'}{' '}
                Divine/h
              </span>{' '}
              ({c.history!.sessions} sessões{c.history!.lowSample ? ', poucas' : ''})
            </li>
          ))}
        </ul>
      )}

      <button
        className={`${button} mt-3`}
        title="Abre o editor preenchido. Marque acima os itens de entrada que você vai usar."
        onClick={() => onCreate(strategyFromIdea(idea, chosen, { league: market.league, date: new Date() }))}
      >
        Criar estratégia com isso
      </button>
    </article>
  )
}
