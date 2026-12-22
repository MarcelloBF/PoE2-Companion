/**
 * Estratégias (strategies.json): cartões com custo por mapa (preços atuais) e retorno
 * real das sessões, e o editor (criar/editar/apagar).
 */
import { useState } from 'react'
import type { FarmOverview, FarmStrategy, StrategyCard } from '../../../shared/farm'
import { button, money, panel, primary } from './format'

const EMPTY: FarmStrategy = {
  id: '',
  name: '',
  mechanic: '',
  description: '',
  costs: [{ name: 'Waystone', quantity: 1 }],
  expectedDrops: [],
  requirements: '',
  notes: ''
}

export function FarmStrategies({
  overview,
  onChange,
  draft
}: {
  overview: FarmOverview
  onChange: () => void
  /** Rascunho vindo das "Ideias do mercado": abre o editor já preenchido. */
  draft?: FarmStrategy
}): React.JSX.Element {
  const [editing, setEditing] = useState<FarmStrategy | undefined>(draft)
  const ex = overview.exaltedPerDivine

  if (editing)
    return (
      <StrategyEditor
        initial={editing}
        onDone={() => {
          setEditing(undefined)
          onChange()
        }}
      />
    )

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <button className={primary} onClick={() => setEditing(EMPTY)}>
          Nova estratégia
        </button>
        <button className={button} onClick={() => void window.api.openFarmFile('strategies')}>
          Abrir strategies.json
        </button>
        <button className={button} onClick={() => void window.api.openFarmFile('mechanics')}>
          Abrir mechanics.json (item → mecânica)
        </button>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        {overview.strategies.map((c) => (
          <Card
            key={c.strategy.id}
            card={c}
            ex={ex}
            onEdit={() => setEditing(c.strategy)}
            onChange={onChange}
          />
        ))}
      </div>
    </div>
  )
}

function Card({
  card,
  ex,
  onEdit,
  onChange
}: {
  card: StrategyCard
  ex?: number
  onEdit: () => void
  onChange: () => void
}) {
  const s = card.strategy
  const h = card.history
  return (
    <article className={panel}>
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="font-display text-lg text-poe-gold">{s.name}</h3>
        {s.mechanic && <span className="rounded bg-black/30 px-2 text-xs text-poe-muted">{s.mechanic}</span>}
      </div>
      {s.example && (
        <p className="mt-1 rounded bg-amber-900/30 px-2 py-0.5 text-xs text-amber-300">
          exemplo — edite para a liga atual
        </p>
      )}
      {s.description && <p className="mt-2 text-poe-muted">{s.description}</p>}

      <h4 className="mt-3 text-xs uppercase text-poe-muted">Custo por mapa (preços de agora)</h4>
      <ul className="mt-1 space-y-0.5 text-xs">
        {card.costs.map((c, i) => (
          <li key={i} className="flex justify-between">
            <span>
              {c.quantity}× {c.name}
              {c.source === 'manual' && <span className="text-poe-muted"> (preço manual)</span>}
            </span>
            <span className={c.totalDivine === undefined ? 'text-amber-300' : ''}>
              {c.totalDivine === undefined ? 'sem preço' : money(c.totalDivine, ex)}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-1 text-right">
        Total: <span className="text-poe-gold">{money(card.costPerMapDivine, ex)}</span>
      </p>

      <h4 className="mt-3 text-xs uppercase text-poe-muted">Retorno real (suas sessões)</h4>
      {h ? (
        <p className="text-xs">
          <span className="text-poe-gold">
            {h.divinePerHour?.toLocaleString('pt-BR', { maximumFractionDigits: 2 }) ?? '—'} Divine/hora
          </span>{' '}
          em {h.sessions} sessão(ões), {h.hours.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} h
          {h.lowSample && <span className="text-amber-300"> · poucas sessões para confiar no número</span>}
        </p>
      ) : (
        <p className="text-xs text-poe-muted">Nenhuma sessão finalizada ainda.</p>
      )}

      {s.expectedDrops.length > 0 && (
        <p className="mt-2 text-xs">
          <span className="text-poe-muted">Drops esperados:</span> {s.expectedDrops.join(', ')}
        </p>
      )}
      {s.requirements && (
        <p className="mt-1 text-xs">
          <span className="text-poe-muted">Requisitos:</span> {s.requirements}
        </p>
      )}
      {s.notes && <p className="mt-1 text-xs text-poe-muted">{s.notes}</p>}

      <div className="mt-3 flex gap-2">
        <button className={button} onClick={onEdit}>
          Editar
        </button>
        <button
          className={button}
          onClick={() => {
            if (confirm(`Apagar a estratégia "${s.name}"? As sessões já feitas continuam no histórico.`))
              void window.api.deleteStrategy(s.id).then((r) => {
                if (r.error) alert(r.error)
                onChange()
              })
          }}
        >
          Apagar
        </button>
      </div>
    </article>
  )
}

function StrategyEditor({ initial, onDone }: { initial: FarmStrategy; onDone: () => void }) {
  const [s, setS] = useState<FarmStrategy>(initial)
  const [drops, setDrops] = useState(initial.expectedDrops.join(', '))
  const [error, setError] = useState<string>()
  const set = <K extends keyof FarmStrategy>(k: K, v: FarmStrategy[K]) => setS({ ...s, [k]: v })
  const setCost = (i: number, patch: Partial<FarmStrategy['costs'][number]>) =>
    set(
      'costs',
      s.costs.map((c, j) => (j === i ? { ...c, ...patch } : c))
    )

  const save = async () => {
    const r = await window.api.saveStrategy({
      ...s,
      expectedDrops: drops
        .split(',')
        .map((d) => d.trim())
        .filter(Boolean)
    })
    if (r.error) setError(r.error)
    else onDone()
  }

  return (
    <section className={`${panel} max-w-3xl space-y-3`}>
      <h3 className="font-display text-lg text-poe-gold">
        {initial.id ? 'Editar estratégia' : 'Nova estratégia'}
      </h3>
      <div className="grid gap-3 md:grid-cols-2">
        <Field label="Nome">
          <input className="input" value={s.name} onChange={(e) => set('name', e.target.value)} />
        </Field>
        <Field label="Mecânica (ex.: Breach, Ritual)">
          <input className="input" value={s.mechanic} onChange={(e) => set('mechanic', e.target.value)} />
        </Field>
      </div>
      <Field label="Descrição curta">
        <input className="input" value={s.description} onChange={(e) => set('description', e.target.value)} />
      </Field>

      <div>
        <div className="mb-1 text-xs text-poe-muted">
          Itens gastos por mapa. O nome igual ao do jogo (ex.: "Breach Splinter") pega o preço do poe.ninja;
          para waystones e o que não tem lá, ponha um preço manual em Exalted.
        </div>
        {s.costs.map((c, i) => (
          <div key={i} className="mb-2 grid grid-cols-[1fr_80px_140px_auto] gap-2">
            <input
              className="input"
              placeholder="Item"
              value={c.name}
              onChange={(e) => setCost(i, { name: e.target.value })}
            />
            <input
              className="input"
              inputMode="decimal"
              title="Quantidade"
              value={c.quantity}
              onChange={(e) => setCost(i, { quantity: Number(e.target.value.replace(',', '.')) || 0 })}
            />
            <input
              className="input"
              inputMode="decimal"
              placeholder="preço manual (Ex)"
              value={c.manualPriceExalted ?? ''}
              onChange={(e) => {
                const v = e.target.value.replace(',', '.')
                setCost(i, { manualPriceExalted: v === '' ? undefined : Number(v) })
              }}
            />
            <button
              className={button}
              onClick={() =>
                set(
                  'costs',
                  s.costs.filter((_, j) => j !== i)
                )
              }
            >
              Tirar
            </button>
          </div>
        ))}
        <button className={button} onClick={() => set('costs', [...s.costs, { name: '', quantity: 1 }])}>
          + item de custo
        </button>
      </div>

      <Field label="Drops principais esperados (separados por vírgula)">
        <input className="input" value={drops} onChange={(e) => setDrops(e.target.value)} />
      </Field>
      <Field label="Requisitos (só texto, ex.: precisa de 1 milhão de DPS)">
        <input
          className="input"
          value={s.requirements}
          onChange={(e) => set('requirements', e.target.value)}
        />
      </Field>
      <Field label="Observações">
        <textarea className="input h-20" value={s.notes} onChange={(e) => set('notes', e.target.value)} />
      </Field>
      {error && <p className="text-red-400">{error}</p>}
      <div className="flex gap-2">
        <button className={primary} onClick={() => void save()}>
          Salvar
        </button>
        <button className={button} onClick={onDone}>
          Cancelar
        </button>
      </div>
    </section>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block text-xs text-poe-muted">
      {label}
      <div className="mt-1 text-sm text-poe-text">{children}</div>
    </label>
  )
}
