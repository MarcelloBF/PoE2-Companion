/**
 * Planejador: caminhos candidatos com checklist, simulação (no worker) e
 * registro no diário do que você gastou de verdade.
 */
import { useEffect, useState } from 'react'
import { BookPlus, Play, ShoppingCart } from 'lucide-react'
import type { CraftItem, CraftPath, CraftTarget, SimResult } from '../../../shared/crafting'
import { chance, exCost, num } from './craftUi'

interface Props {
  item: CraftItem
  targets: CraftTarget[]
  onOpenUpgrade: () => void
}

interface SimState {
  loading?: boolean
  result?: SimResult
  perDivine?: number
  error?: string
}

export function CraftPaths({ item, targets, onOpenUpgrade }: Props): React.JSX.Element {
  const [paths, setPaths] = useState<CraftPath[]>([])
  const [sims, setSims] = useState<Record<string, SimState>>({})
  const [runs, setRuns] = useState(10000)
  const [basePrice, setBasePrice] = useState(0)
  const [logFor, setLogFor] = useState<CraftPath>()

  useEffect(() => {
    if (!targets.length) return
    void window.api.craftingPaths(item, targets).then((p) => {
      setPaths(p)
      setSims({})
    })
  }, [item, targets])

  const simulate = async (p: CraftPath) => {
    setSims((s) => ({ ...s, [p.id]: { loading: true } }))
    const r = await window.api.craftingSimulate(item, targets, p.id, runs, basePrice || undefined)
    setSims((s) => ({
      ...s,
      [p.id]: r.error
        ? { error: r.error }
        : { result: r.result!, ...(r.exaltedPerDivine ? { perDivine: r.exaltedPerDivine } : {}) }
    }))
  }

  if (!targets.length)
    return <p className="text-sm text-poe-muted">Defina um objetivo para ver os caminhos.</p>

  const ranked = [...paths].sort((a, b) => {
    const ra = sims[a.id]?.result
    const rb = sims[b.id]?.result
    if (!ra || !rb) return 0
    return ra.meanCost / Math.max(0.01, ra.successRate) - rb.meanCost / Math.max(0.01, rb.successRate)
  })

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-3 text-sm">
        <label className="space-y-1">
          <span className="block text-xs text-poe-muted">Quantas vezes simular</span>
          <select className="input w-auto" value={runs} onChange={(e) => setRuns(Number(e.target.value))}>
            {[10000, 25000, 50000].map((n) => (
              <option key={n} value={n}>
                {n.toLocaleString('pt-BR')}
              </option>
            ))}
          </select>
        </label>
        <label className="space-y-1">
          <span className="block text-xs text-poe-muted">Preço da base nova (Exalted)</span>
          <input
            inputMode="decimal"

            className="input w-28"
            value={basePrice}
            onChange={(e) => setBasePrice(Math.max(0, Number(e.target.value) || 0))}
          />
        </label>
        <button className="btn-primary" onClick={() => paths.forEach((p) => void simulate(p))}>
          <Play size={14} /> Simular todos
        </button>
        <button
          className="btn"
          onClick={onOpenUpgrade}
          title="O agente de upgrade (Fase 3) busca o item pronto no trade"
        >
          <ShoppingCart size={14} /> Comparar com comprar pronto
        </button>
      </div>

      {ranked.map((p) => {
        const s = sims[p.id]
        const r = s?.result
        return (
          <section key={p.id} className="panel space-y-2 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="flex-1 font-medium text-poe-gold-bright">{p.title}</h3>
              <button className="btn" onClick={() => void simulate(p)} disabled={s?.loading}>
                <Play size={13} /> {s?.loading ? 'Simulando…' : 'Simular'}
              </button>
              <button className="btn" onClick={() => setLogFor(logFor?.id === p.id ? undefined : p)}>
                <BookPlus size={13} /> Registrar no diário
              </button>
            </div>
            <ol className="list-decimal space-y-0.5 pl-5 text-poe-muted">
              {p.checklist.map((c, i) => (
                <li key={i}>{c}</li>
              ))}
            </ol>
            {s?.error && <p className="text-poe-bad">{s.error}</p>}
            {r && <SimView r={r} perDivine={s.perDivine} fromScratch={p.fromScratch} />}
            {logFor?.id === p.id && (
              <JournalForm
                path={p}
                item={item}
                targets={targets}
                expected={r && r.successRate > 0 ? r.meanCost / r.successRate : undefined}
                onDone={() => setLogFor(undefined)}
              />
            )}
          </section>
        )
      })}
    </div>
  )
}

function SimView({
  r,
  perDivine,
  fromScratch
}: {
  r: SimResult
  perDivine?: number
  fromScratch: boolean
}): React.JSX.Element {
  const max = Math.max(1, ...r.histogram.map((h) => h.count))
  return (
    <div className="space-y-2 rounded bg-black/20 p-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        <Stat
          label="Dá certo"
          value={chance(r.successRate)}
          hint={fromScratch ? 'em até 50 bases' : 'neste item'}
        />
        <Stat label="Gasto médio" value={exCost(r.meanCost, perDivine)} />
        <Stat label="Gasto típico" value={exCost(r.medianCost, perDivine)} hint="metade gasta menos" />
        <Stat label="Se der azar" value={exCost(r.p90Cost, perDivine)} hint="9 em 10 gastam menos" />
        <Stat label="Bases gastas" value={num(r.meanBases)} hint={`${chance(r.successPerBase)} por base`} />
      </div>
      <div
        className="flex h-16 items-end gap-0.5"
        title="Quanto as simulações gastaram (cada barra = uma faixa de gasto)"
      >
        {r.histogram.map((h, i) => (
          <div
            key={i}
            className="flex-1 rounded-t bg-poe-accent/70"
            style={{ height: `${(h.count / max) * 100}%` }}
            title={`${num(h.from)}–${num(h.to)} Ex: ${h.count} simulações`}
          />
        ))}
      </div>
      <p className="text-xs text-poe-muted">
        Uso médio:{' '}
        {Object.entries(r.usage)
          .map(([k, v]) => `${num(v)}× ${k}`)
          .join(' · ')}
        {r.missingPrices.length > 0 && (
          <> · sem preço no poe.ninja (contado como 0): {r.missingPrices.join(', ')}</>
        )}
      </p>
      <p className="text-xs text-poe-muted">
        Craft simulado {r.runs.toLocaleString('pt-BR')} vezes com chances aproximadas. É estimativa, não
        garantia.
      </p>
    </div>
  )
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }): React.JSX.Element {
  return (
    <div>
      <div className="text-[11px] uppercase tracking-wide text-poe-muted">{label}</div>
      <div className="font-medium">{value}</div>
      {hint && <div className="text-[10px] text-poe-muted">{hint}</div>}
    </div>
  )
}

function JournalForm(props: {
  path: CraftPath
  item: CraftItem
  targets: CraftTarget[]
  expected?: number
  onDone: () => void
}): React.JSX.Element {
  const [usage, setUsage] = useState('')
  const [cost, setCost] = useState(0)
  const [success, setSuccess] = useState(true)
  const [notes, setNotes] = useState('')
  const save = async () => {
    const parsed: Record<string, number> = {}
    for (const part of usage.split(/[,;\n]/)) {
      const m = /^\s*(\d+(?:[.,]\d+)?)\s*x?\s*(.+?)\s*$/i.exec(part)
      if (m) parsed[m[2]!] = Number(m[1]!.replace(',', '.'))
    }
    await window.api.craftingJournalAdd({
      base: props.item.base,
      pathTitle: props.path.title,
      targets: props.targets,
      usage: parsed,
      ...(props.expected !== undefined ? { expectedCostExalted: props.expected } : {}),
      actualCostExalted: cost,
      success,
      ...(notes ? { notes } : {})
    })
    props.onDone()
  }
  return (
    <div className="grid gap-2 rounded border border-poe-border p-3 sm:grid-cols-2">
      <label className="space-y-1 sm:col-span-2">
        <span className="text-xs text-poe-muted">O que você usou (ex.: 12 Exalted Orb, 1 Regal Orb)</span>
        <input className="input w-full" value={usage} onChange={(e) => setUsage(e.target.value)} />
      </label>
      <label className="space-y-1">
        <span className="text-xs text-poe-muted">Gasto total (Exalted)</span>
        <input
          inputMode="decimal"

          className="input w-full"
          value={cost}
          onChange={(e) => setCost(Number(e.target.value) || 0)}
        />
      </label>
      <label className="space-y-1">
        <span className="text-xs text-poe-muted">Resultado</span>
        <select
          className="input w-full"
          value={success ? 'y' : 'n'}
          onChange={(e) => setSuccess(e.target.value === 'y')}
        >
          <option value="y">Deu certo</option>
          <option value="n">Não deu</option>
        </select>
      </label>
      <label className="space-y-1 sm:col-span-2">
        <span className="text-xs text-poe-muted">Notas</span>
        <input className="input w-full" value={notes} onChange={(e) => setNotes(e.target.value)} />
      </label>
      <div className="flex items-center gap-2 sm:col-span-2">
        <button className="btn-primary" onClick={() => void save()}>
          Salvar no diário
        </button>
        <span className="text-xs text-poe-muted">
          Esperado pela simulação:{' '}
          {props.expected !== undefined ? exCost(props.expected) : 'simule antes para comparar'}
        </span>
      </div>
    </div>
  )
}
