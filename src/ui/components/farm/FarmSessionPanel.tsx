/**
 * Sessão de farm: iniciar, cronômetro com pausa, gastos (+1 mapa), loot (hotkey ou manual)
 * e o resumo ao finalizar. Os preços de cada registro ficam congelados.
 */
import { useEffect, useState } from 'react'
import type { FarmEntryKind, FarmOverview, SessionSummary } from '../../../shared/farm'
import type { FarmResult } from '../../../shared/ipc'
import { button, duration, money, panel, primary } from './format'
import { CsvExportButton } from '../extras/ExtrasParts'

export function FarmSessionPanel({
  overview,
  onChange
}: {
  overview: FarmOverview
  onChange: () => void
}): React.JSX.Element {
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)
  const active = overview.active

  const act = async (fn: () => Promise<FarmResult>) => {
    setBusy(true)
    setError(undefined)
    try {
      const r = await fn()
      if (r.error) setError(r.error)
      onChange()
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-4">
      {active ? (
        <ActiveSession summary={active} act={act} busy={busy} overview={overview} />
      ) : (
        <StartSession overview={overview} act={act} busy={busy} />
      )}
      {error && <p className="text-red-400">{error}</p>}
      {overview.recent.length > 0 && <RecentSessions overview={overview} onChange={onChange} />}
    </div>
  )
}

function StartSession({
  overview,
  act,
  busy
}: {
  overview: FarmOverview
  act: (fn: () => Promise<FarmResult>) => Promise<void>
  busy: boolean
}) {
  const [strategy, setStrategy] = useState(overview.strategies[0]?.strategy.id ?? '')
  const [character, setCharacter] = useState(overview.characterName ?? '')
  if (overview.strategies.length === 0)
    return <p className={panel}>Crie uma estratégia na aba "Estratégias" para começar uma sessão.</p>
  return (
    <section className={panel}>
      <h3 className="mb-3 font-display text-lg text-poe-gold">Nova sessão de farm</h3>
      <div className="grid gap-3 md:grid-cols-[1fr_1fr_auto] md:items-end">
        <label className="text-xs text-poe-muted">
          Estratégia
          <select className="input mt-1" value={strategy} onChange={(e) => setStrategy(e.target.value)}>
            {overview.strategies.map((c) => (
              <option key={c.strategy.id} value={c.strategy.id}>
                {c.strategy.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-poe-muted">
          Personagem
          <input className="input mt-1" value={character} onChange={(e) => setCharacter(e.target.value)} />
        </label>
        <button
          className={primary}
          disabled={busy || !strategy}
          onClick={() => void act(() => window.api.startFarmSession(strategy, character))}
        >
          Iniciar sessão
        </button>
      </div>
      <p className="mt-3 text-xs text-poe-muted">
        Durante a sessão, passe o mouse num item do loot e aperte <b>{overview.lootHotkey}</b>: o app faz o
        price check e soma o valor ao loot. Liga: {overview.league}.
      </p>
    </section>
  )
}

function useNow(running: boolean): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!running) return
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [running])
  return now
}

function ActiveSession({
  summary,
  act,
  busy,
  overview
}: {
  summary: SessionSummary
  act: (fn: () => Promise<FarmResult>) => Promise<void>
  busy: boolean
  overview: FarmOverview
}) {
  const s = summary.session
  const now = useNow(s.status === 'running')
  const elapsed = s.activeMs + (s.runningSince !== undefined ? Math.max(0, now - s.runningSince) : 0)
  const ex = s.exaltedPerDivine
  const hours = elapsed / 3_600_000
  const card = overview.strategies.find((c) => c.strategy.id === s.strategyId)

  return (
    <section className={panel}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h3 className="font-display text-lg text-poe-gold">{s.strategyName}</h3>
          <p className="text-xs text-poe-muted">
            {s.character} · {s.league} · {s.status === 'paused' ? 'pausada' : 'rodando'}
          </p>
        </div>
        <div className="font-mono text-3xl text-poe-text">{duration(elapsed)}</div>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        {s.status === 'running' ? (
          <button className={button} disabled={busy} onClick={() => void act(window.api.pauseFarmSession)}>
            Pausar
          </button>
        ) : (
          <button className={button} disabled={busy} onClick={() => void act(window.api.resumeFarmSession)}>
            Continuar
          </button>
        )}
        <button
          className={button}
          disabled={busy}
          onClick={() => {
            if (confirm('Finalizar a sessão? O resumo fica salvo no histórico.'))
              void act(window.api.finishFarmSession)
          }}
        >
          Finalizar
        </button>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Stat label="Loot" value={money(summary.lootDivine, ex)} tone="text-green-400" />
        <Stat label="Gastos" value={money(summary.costDivine, ex)} tone="text-red-400" />
        <Stat label="Lucro líquido" value={money(summary.netDivine, ex)} tone="text-poe-gold" />
        <Stat
          label="Divine/hora"
          value={
            hours > 0.01
              ? (summary.netDivine / hours).toLocaleString('pt-BR', { maximumFractionDigits: 2 })
              : '—'
          }
        />
        <Stat label="Mapas" value={String(s.maps)} />
        <Stat label="Lucro por mapa" value={money(summary.profitPerMap, ex)} />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <div>
          <h4 className="mb-2 text-poe-gold">Gastos</h4>
          <div className="flex flex-wrap gap-2">
            <button className={button} disabled={busy} onClick={() => void act(window.api.addFarmMap)}>
              +1 mapa{card && card.costPerMapDivine > 0 ? ` (${money(card.costPerMapDivine, ex)})` : ''}
            </button>
            {card?.costs.map((c) => (
              <button
                key={c.name}
                className={button}
                disabled={busy || c.unitDivine === undefined}
                title={c.unitDivine === undefined ? 'Sem preço: use a entrada manual' : undefined}
                onClick={() =>
                  void act(() =>
                    window.api.addFarmEntry({ kind: 'cost', name: c.name, quantity: 1, ...unitOf(c) })
                  )
                }
              >
                +1 {c.name}
              </button>
            ))}
          </div>
          {card && card.unpriced.length > 0 && (
            <p className="mt-1 text-xs text-amber-300">
              Sem preço (não entram no "+1 mapa"): {card.unpriced.join(', ')}. Ponha um preço manual na
              estratégia.
            </p>
          )}
        </div>
        <ManualEntry act={act} busy={busy} />
      </div>

      <EntryList summary={summary} act={act} />
    </section>
  )
}

/** Custo com preço manual: manda o preço; os do poe.ninja são buscados de novo na hora. */
function unitOf(c: { unitDivine?: number; source: string }) {
  return c.source === 'manual' && c.unitDivine !== undefined
    ? { unitPrice: { amount: c.unitDivine, currency: 'divine' as const } }
    : {}
}

function ManualEntry({
  act,
  busy
}: {
  act: (fn: () => Promise<FarmResult>) => Promise<void>
  busy: boolean
}) {
  const [kind, setKind] = useState<FarmEntryKind>('loot')
  const [name, setName] = useState('')
  const [qty, setQty] = useState('1')
  const [price, setPrice] = useState('')
  const [currency, setCurrency] = useState<'exalted' | 'divine'>('divine')
  const submit = () => {
    const amount = Number(price.replace(',', '.'))
    void act(() =>
      window.api.addFarmEntry({
        kind,
        name,
        quantity: Number(qty.replace(',', '.')) || 1,
        unitPrice: price.trim() && Number.isFinite(amount) ? { amount, currency } : undefined
      })
    ).then(() => {
      setName('')
      setPrice('')
      setQty('1')
    })
  }
  return (
    <div>
      <h4 className="mb-2 text-poe-gold">Entrada manual</h4>
      <div className="grid grid-cols-[110px_1fr_70px] gap-2">
        <select className="input" value={kind} onChange={(e) => setKind(e.target.value as FarmEntryKind)}>
          <option value="loot">Loot</option>
          <option value="cost">Gasto</option>
        </select>
        <input
          className="input"
          placeholder='ex.: "vendi 3 itens" ou "Divine Orb"'
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <input
          className="input"
          inputMode="decimal"
          title="Quantidade"
          value={qty}
          onChange={(e) => setQty(e.target.value)}
        />
      </div>
      <div className="mt-2 grid grid-cols-[1fr_110px_auto] gap-2">
        <input
          className="input"
          inputMode="decimal"
          placeholder="preço de cada (vazio = poe.ninja)"
          value={price}
          onChange={(e) => setPrice(e.target.value)}
        />
        <select
          className="input"
          value={currency}
          onChange={(e) => setCurrency(e.target.value as 'exalted' | 'divine')}
        >
          <option value="divine">Divine</option>
          <option value="exalted">Exalted</option>
        </select>
        <button className={button} disabled={busy || !name.trim()} onClick={submit}>
          Adicionar
        </button>
      </div>
    </div>
  )
}

function EntryList({
  summary,
  act
}: {
  summary: SessionSummary
  act: (fn: () => Promise<FarmResult>) => Promise<void>
}) {
  const ex = summary.session.exaltedPerDivine
  if (summary.entries.length === 0)
    return <p className="mt-4 text-xs text-poe-muted">Nenhum registro ainda.</p>
  return (
    <div className="mt-4 max-h-72 overflow-y-auto">
      <table className="w-full text-xs">
        <thead className="text-left text-poe-muted">
          <tr>
            <th className="py-1">Hora</th>
            <th>Item</th>
            <th className="text-right">Qtd.</th>
            <th className="text-right">Total</th>
            <th className="pl-2">Fonte</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {summary.entries.map((e) => (
            <tr key={e.id} className="border-t border-poe-border/40">
              <td className="py-1 text-poe-muted">{new Date(e.at).toLocaleTimeString('pt-BR')}</td>
              <td className={e.kind === 'cost' ? 'text-red-300' : 'text-green-300'}>
                {e.kind === 'cost' ? '− ' : '+ '}
                {e.name}
              </td>
              <td className="text-right">{e.quantity.toLocaleString('pt-BR')}</td>
              <td className="text-right">{money(e.totalDivine, ex)}</td>
              <td className="pl-2 text-poe-muted">
                {e.source === 'manual' ? 'manual' : e.source === 'trade' ? 'trade' : 'poe.ninja'}
              </td>
              <td className="text-right">
                <button
                  className="text-poe-muted hover:text-red-400"
                  title="Remover"
                  onClick={() => void act(() => window.api.removeFarmEntry(e.id))}
                >
                  ×
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="rounded-lg border border-poe-border/70 bg-black/25 px-3 py-2">
      <div className="text-[11px] uppercase text-poe-muted">{label}</div>
      <div className={`text-lg ${tone ?? 'text-poe-text'}`}>{value}</div>
    </div>
  )
}

function RecentSessions({ overview, onChange }: { overview: FarmOverview; onChange: () => void }) {
  const [open, setOpen] = useState<number | undefined>(overview.recent[0]?.session.id)
  return (
    <section className={panel}>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-poe-gold">Sessões finalizadas</h3>
        <CsvExportButton which="farm" />
      </div>
      <table className="w-full text-xs">
        <thead className="text-left text-poe-muted">
          <tr>
            <th className="py-1">Data</th>
            <th>Estratégia</th>
            <th>Personagem</th>
            <th className="text-right">Tempo</th>
            <th className="text-right">Mapas</th>
            <th className="text-right">Lucro líquido</th>
            <th className="text-right">Divine/h</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {overview.recent.map((r) => {
            const s = r.session
            return (
              <FragmentRow key={s.id}>
                <tr
                  className="cursor-pointer border-t border-poe-border/40 hover:bg-black/20"
                  onClick={() => setOpen(open === s.id ? undefined : s.id)}
                >
                  <td className="py-1">{new Date(s.startedAt).toLocaleString('pt-BR')}</td>
                  <td>{s.strategyName}</td>
                  <td>{s.character}</td>
                  <td className="text-right">{duration(r.elapsedMs)}</td>
                  <td className="text-right">{s.maps}</td>
                  <td className="text-right">{money(r.netDivine, s.exaltedPerDivine)}</td>
                  <td className="text-right text-poe-gold">
                    {r.divinePerHour?.toLocaleString('pt-BR', { maximumFractionDigits: 2 }) ?? '—'}
                  </td>
                  <td className="text-right">
                    <button
                      className="text-poe-muted hover:text-red-400"
                      title="Apagar sessão"
                      onClick={(e) => {
                        e.stopPropagation()
                        if (confirm('Apagar esta sessão do histórico? Não dá para desfazer.'))
                          void window.api.deleteFarmSession(s.id).then(onChange)
                      }}
                    >
                      ×
                    </button>
                  </td>
                </tr>
                {open === s.id && (
                  <tr>
                    <td colSpan={8} className="pb-2 pl-4 text-poe-muted">
                      Loot {money(r.lootDivine, s.exaltedPerDivine)} · gastos{' '}
                      {money(r.costDivine, s.exaltedPerDivine)} · por mapa{' '}
                      {money(r.profitPerMap, s.exaltedPerDivine)} · top drops:{' '}
                      {r.topDrops
                        .map((d) => `${d.quantity}× ${d.name} (${money(d.totalDivine, s.exaltedPerDivine)})`)
                        .join(', ') || '—'}
                    </td>
                  </tr>
                )}
              </FragmentRow>
            )
          })}
        </tbody>
      </table>
    </section>
  )
}

function FragmentRow({ children }: { children: React.ReactNode }) {
  return <>{children}</>
}
