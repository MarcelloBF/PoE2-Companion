/**
 * Aba "Upgrade" (Fase 3): escolher a necessidade (detectada ou da lista), orçamento
 * opcional e slot; o agente busca no trade e mostra os itens mais baratos.
 */
import { useCallback, useEffect, useState } from 'react'
import { slotLabel } from '../../shared/build'
import type {
  NeedKind,
  SkillLevelType,
  UpgradeHistoryEntry,
  UpgradeOverview,
  UpgradeRequest,
  UpgradeResult
} from '../../shared/upgrade'
import { UpgradeResultView } from '../components/UpgradeResultView'

const SLOTS = [
  'Ring 1',
  'Ring 2',
  'Amulet',
  'Belt',
  'Helmet',
  'Body Armour',
  'Gloves',
  'Boots',
  'Weapon 1',
  'Weapon 2'
]

export function UpgradePage(): React.JSX.Element {
  const [overview, setOverview] = useState<UpgradeOverview>()
  const [history, setHistory] = useState<UpgradeHistoryEntry[]>([])
  const [kind, setKind] = useState<NeedKind>('fire-res')
  const [amount, setAmount] = useState('')
  const [skillType, setSkillType] = useState<SkillLevelType>('all')
  const [budget, setBudget] = useState('')
  const [budgetCurrency, setBudgetCurrency] = useState<'exalted' | 'divine'>('exalted')
  const [slot, setSlot] = useState('')
  const [running, setRunning] = useState(false)
  const [wait, setWait] = useState<number>()
  const [error, setError] = useState<string>()
  const [result, setResult] = useState<UpgradeResult>()

  const load = useCallback(
    () => Promise.all([window.api.getUpgradeOverview(), window.api.listUpgradeHistory()]),
    []
  )
  useEffect(() => {
    void load().then(([o, h]) => {
      setOverview(o)
      setHistory(h)
      const first = o.detected[0]
      if (first) {
        setKind(first.need.kind)
        setAmount(String(first.need.amount ?? ''))
      }
    })
  }, [load])
  useEffect(() => window.api.onRateLimitWait((s) => setWait(s)), [])

  if (!overview) return <p className="text-poe-muted">Carregando…</p>
  const option = overview.needOptions.find((o) => o.kind === kind)

  const run = async () => {
    const request: UpgradeRequest = { need: { kind } }
    if (option?.needsAmount) request.need.amount = Number(amount.replace(',', '.'))
    if (kind === 'skill-level') request.need.skillType = skillType
    const b = Number(budget.replace(',', '.'))
    if (budget && b > 0) request.budget = { amount: b, currency: budgetCurrency }
    if (slot) request.slot = slot
    setRunning(true)
    setError(undefined)
    setWait(undefined)
    try {
      const res = await window.api.runUpgrade(request)
      if (res.error) setError(res.error)
      if (res.result) setResult(res.result)
      setHistory(await window.api.listUpgradeHistory())
    } finally {
      setRunning(false)
      setWait(undefined)
    }
  }

  const openHistory = async (id: number) => {
    const r = await window.api.getUpgradeHistory(id)
    if (r) setResult(r)
  }

  return (
    <div className="grid gap-6 xl:grid-cols-[380px_1fr]">
      <div className="space-y-6">
        <section className="panel text-sm">
          <h2 className="mb-1 font-display text-lg text-poe-gold">Agente de upgrade</h2>
          <p className="mb-3 text-xs text-poe-muted">
            Acha o item mais barato que resolve o que você precisa sem estragar o resto da build.
            {overview.characterName && <> Personagem: {overview.characterName}.</>}
          </p>
          {overview.blocker ? (
            <p className="text-amber-300">{overview.blocker}</p>
          ) : (
            <>
              {overview.detected.length > 0 && (
                <div className="mb-4">
                  <h3 className="mb-1 text-xs uppercase text-poe-muted">Detectado no painel de status</h3>
                  <ul className="space-y-1">
                    {overview.detected.map((d) => (
                      <li key={d.title}>
                        <button
                          className={`w-full rounded border px-2 py-1 text-left hover:border-poe-gold ${
                            kind === d.need.kind ? 'border-poe-gold/60' : 'border-poe-border'
                          }`}
                          title={d.detail}
                          onClick={() => {
                            setKind(d.need.kind)
                            setAmount(String(d.need.amount ?? ''))
                          }}
                        >
                          {d.title}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <label className="mb-1 block text-xs text-poe-muted">O que você precisa</label>
              <select
                className="input mb-3"
                value={kind}
                onChange={(e) => setKind(e.target.value as NeedKind)}
              >
                {overview.needOptions.map((o) => (
                  <option key={o.kind} value={o.kind}>
                    {o.label}
                  </option>
                ))}
              </select>

              {kind === 'skill-level' && (
                <>
                  <label className="mb-1 block text-xs text-poe-muted">Nível de quais skills</label>
                  <select
                    className="input mb-3"
                    value={skillType}
                    onChange={(e) => setSkillType(e.target.value as SkillLevelType)}
                  >
                    {overview.skillTypes.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </>
              )}

              {option?.needsAmount && (
                <>
                  <label className="mb-1 block text-xs text-poe-muted">
                    Quanto precisa{option.unit ? ` (${option.unit})` : ''}
                  </label>
                  <input
                    className="input mb-3"
                    inputMode="decimal"
                    placeholder={kind === 'skill-level' ? '1' : 'ex.: 23'}
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                  />
                </>
              )}
              {kind === 'damage' && (
                <p className="mb-3 text-xs text-poe-muted">
                  Usa “O que importa na build” (Personagem → Minhas builds): o item novo precisa somar mais
                  que o atual.
                  {!overview.hasProfile && ' Importe uma build de referência para o app saber o que importa.'}
                </p>
              )}

              <label className="mb-1 block text-xs text-poe-muted">Orçamento máximo (opcional)</label>
              <div className="mb-3 flex gap-2">
                <input
                  className="input"
                  inputMode="decimal"
                  placeholder="sem limite"
                  value={budget}
                  onChange={(e) => setBudget(e.target.value)}
                />
                <select
                  className="input w-32"
                  value={budgetCurrency}
                  onChange={(e) => setBudgetCurrency(e.target.value as 'exalted' | 'divine')}
                >
                  <option value="exalted">Exalted</option>
                  <option value="divine">Divine</option>
                </select>
              </div>

              <label className="mb-1 block text-xs text-poe-muted">Slot</label>
              <select className="input mb-4" value={slot} onChange={(e) => setSlot(e.target.value)}>
                <option value="">Automático (menor custo de troca)</option>
                {SLOTS.map((s) => (
                  <option key={s} value={s}>
                    {slotLabel(s)}
                  </option>
                ))}
              </select>

              <button className="w-full btn-primary" disabled={running} onClick={() => void run()}>
                {running ? 'Procurando…' : 'Procurar upgrade'}
              </button>
              <p className="mt-2 text-xs text-poe-muted">
                Usa no máximo {overview.maxSearches} buscas no trade (muda nas Configurações).{' '}
                {overview.pobAvailable
                  ? 'O ganho de cada item é calculado pelo Path of Building.'
                  : 'Sem o Path of Building configurado, o ganho é uma estimativa aproximada.'}
              </p>
              {running && wait !== undefined && (
                <p className="mt-2 text-xs text-amber-300">
                  O trade pediu para esperar {wait}s (limite de buscas). Aguardando…
                </p>
              )}
              {error && <p className="mt-2 text-red-400">{error}</p>}
            </>
          )}
        </section>

        {history.length > 0 && (
          <section className="panel text-sm">
            <h3 className="mb-2 text-poe-gold">Histórico</h3>
            <ul className="space-y-1">
              {history.map((h) => (
                <li key={h.id}>
                  <button
                    className="w-full text-left text-xs hover:text-poe-gold"
                    onClick={() => void openHistory(h.id)}
                  >
                    <span className="text-poe-muted">{new Date(h.createdAt).toLocaleString('pt-BR')}</span> ·{' '}
                    {h.title}
                    {h.slot && ` · ${slotLabel(h.slot)}`} ·{' '}
                    {h.found > 0
                      ? `${h.found} itens, a partir de ${h.cheapestExalted?.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} Ex`
                      : 'nada encontrado'}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      <div>
        {result ? (
          <UpgradeResultView result={result} />
        ) : (
          <section className="panel text-sm text-poe-muted">
            O resultado aparece aqui: os slots avaliados, as buscas feitas e os 5 itens mais baratos, com o
            que você ganha e perde.
          </section>
        )}
      </div>
    </div>
  )
}
