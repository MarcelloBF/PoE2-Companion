/**
 * Ferramentas da Fase 6, usadas dentro das abas Preço e Farm: conversor, histórico de preços,
 * "vale pegar do chão", wishlist e botão de exportar CSV. Nada roda sozinho: cada busca parte de um clique.
 */
import { useEffect, useMemo, useState } from 'react'
import { Copy, Download, ExternalLink, RefreshCw, Search, Trash2 } from 'lucide-react'
import type {
  ConversionResult,
  ConverterData,
  HistoryItem,
  LootList,
  WishCurrency,
  WishlistEntry
} from '../../../shared/extras'
import { formatCurrency } from '../../../shared/format'

const parseNum = (s: string) => Number(s.replace(',', '.'))
const when = (ms: number) => new Date(ms).toLocaleString('pt-BR')
const shortWhen = (ms: number) =>
  new Date(ms).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  })
const div = (n?: number) => (n === undefined ? '—' : formatCurrency(n, 'divine'))
const ex = (n?: number) => (n === undefined ? '—' : formatCurrency(n, 'exalted'))

// ---------- Conversor ----------

export function Converter(): React.JSX.Element {
  const [data, setData] = useState<ConverterData>()
  const [error, setError] = useState<string>()
  const [amount, setAmount] = useState('1')
  const [from, setFrom] = useState('divine')
  const [to, setTo] = useState('exalted')
  const [result, setResult] = useState<ConversionResult>()

  useEffect(() => {
    void window.api.extrasConverter().then((r) => ('error' in r ? setError(r.error) : setData(r)))
  }, [])

  useEffect(() => {
    const n = parseNum(amount)
    if (!data || !(n >= 0)) return
    let cancelled = false
    void window.api.extrasConvert(n, from, to).then((r) => {
      if (!cancelled && !('error' in r)) setResult(r)
    })
    return () => {
      cancelled = true
    }
  }, [data, amount, from, to])

  if (error) return <p className="text-red-400">{error}</p>
  if (!data) return <p className="text-poe-muted">Carregando cotações do poe.ninja…</p>
  const select = (value: string, onChange: (v: string) => void) => (
    <select className="input min-w-0 flex-1" value={value} onChange={(e) => onChange(e.target.value)}>
      {data.currencies.map((c) => (
        <option key={c.id} value={c.id}>
          {c.name}
        </option>
      ))}
    </select>
  )
  return (
    <section className="panel space-y-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <input
          className="input w-28"
          inputMode="decimal"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
        {select(from, setFrom)}
        <button
          className="btn"
          title="Inverter"
          onClick={() => {
            setFrom(to)
            setTo(from)
          }}
        >
          ⇄
        </button>
        {select(to, setTo)}
      </div>
      {result && (
        <div>
          <div className="font-display text-2xl text-poe-value">
            {result.result.toLocaleString('pt-BR', { maximumSignificantDigits: 6 })} {result.to.name}
          </div>
          <div className="text-xs text-poe-muted">{result.rateText}</div>
        </div>
      )}
      <p className="text-xs text-poe-muted">
        Cotação do poe.ninja ({data.league}) de {when(data.fetchedAt)}
        {data.stale ? ' · sem conexão, usando o último valor salvo' : ''}. É a média do mercado; a troca real
        pode sair um pouco diferente.
      </p>
    </section>
  )
}

// ---------- Histórico ----------

export function History(): React.JSX.Element {
  const [items, setItems] = useState<HistoryItem[]>()
  const [filter, setFilter] = useState('')
  const [open, setOpen] = useState<string>()
  const load = () => void window.api.extrasHistory().then(setItems)
  useEffect(load, [])
  const shown = useMemo(
    () =>
      (items ?? []).filter((i) =>
        `${i.itemName} ${i.baseType}`.toLowerCase().includes(filter.trim().toLowerCase())
      ),
    [items, filter]
  )
  if (!items) return <p className="text-poe-muted">Carregando…</p>
  if (items.length === 0)
    return (
      <p className="text-poe-muted">Nenhum price check ainda. Cada consulta pelo atalho fica salva aqui.</p>
    )
  return (
    <div className="space-y-3 text-sm">
      <input
        className="input"
        placeholder="Buscar item…"
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
      />
      <table className="w-full text-xs [&_td]:px-2 [&_td]:whitespace-nowrap [&_td:first-child]:whitespace-normal [&_th]:px-2">
        <thead className="text-left text-poe-muted">
          <tr>
            <th className="py-1 font-normal">Item</th>
            <th className="font-normal">Liga</th>
            <th className="font-normal">Consultas</th>
            <th className="font-normal">Último preço</th>
            <th className="font-normal">Mín – máx</th>
            <th className="font-normal">Variação</th>
            <th className="font-normal">Última vez</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {shown.map((i) => (
            <HistoryLine
              key={i.key}
              item={i}
              open={open === i.key}
              onToggle={() => setOpen(open === i.key ? undefined : i.key)}
              onDelete={async () => {
                await window.api.extrasHistoryDelete(i)
                load()
              }}
            />
          ))}
        </tbody>
      </table>
    </div>
  )
}

function HistoryLine(props: {
  item: HistoryItem
  open: boolean
  onToggle: () => void
  onDelete: () => void
}): React.JSX.Element {
  const i = props.item
  const change = i.changePercent
  return (
    <>
      <tr className="cursor-pointer border-t border-poe-border/40 hover:bg-white/5" onClick={props.onToggle}>
        <td className="py-1">
          {i.itemName}
          {i.baseType !== i.itemName && <span className="text-poe-muted"> · {i.baseType}</span>}
        </td>
        <td>{i.league}</td>
        <td>{i.checks}</td>
        <td>
          {div(i.lastDivine)} <span className="text-poe-muted">({ex(i.lastExalted)})</span>
        </td>
        <td>
          {div(i.minDivine)} – {div(i.maxDivine)}
        </td>
        <td className={change === undefined ? '' : change >= 0 ? 'text-emerald-400' : 'text-red-400'}>
          {change === undefined ? '—' : `${change >= 0 ? '+' : ''}${change.toFixed(0)}%`}
        </td>
        <td className="whitespace-nowrap">{shortWhen(i.lastAt)}</td>
        <td className="whitespace-nowrap text-right" onClick={(e) => e.stopPropagation()}>
          {i.lastTradeUrl && (
            <button
              className="p-1 text-poe-muted hover:text-poe-gold"
              title="Abrir no trade"
              onClick={() => void window.api.openExternal(i.lastTradeUrl!)}
            >
              <ExternalLink size={14} />
            </button>
          )}
          <button
            className="p-1 text-poe-muted hover:text-red-400"
            title="Apagar do histórico"
            onClick={props.onDelete}
          >
            <Trash2 size={14} />
          </button>
        </td>
      </tr>
      {props.open && (
        <tr>
          <td colSpan={8} className="pb-2">
            <ul className="space-y-0.5 pl-3 text-poe-muted">
              {[...i.points].reverse().map((p) => (
                <li key={p.at}>
                  {when(p.at)} · {div(p.divine)} ({ex(p.exalted)}) ·{' '}
                  {p.source === 'trade' ? 'trade' : 'poe.ninja'}
                </li>
              ))}
            </ul>
          </td>
        </tr>
      )}
    </>
  )
}

// ---------- Vale pegar do chão ----------

export function Loot(): React.JSX.Element {
  const [minEx, setMinEx] = useState('5')
  const [data, setData] = useState<LootList>()
  const [error, setError] = useState<string>()
  const [loading, setLoading] = useState(false)
  const [copied, setCopied] = useState(false)
  const [kind, setKind] = useState<'all' | 'stackable' | 'unique'>('all')

  const load = async () => {
    const n = parseNum(minEx)
    if (!(n > 0)) return
    setLoading(true)
    setError(undefined)
    const r = await window.api.extrasLoot(n)
    setLoading(false)
    if ('error' in r) setError(r.error)
    else setData(r)
  }
  // Primeira carga com 5 Ex; depois o usuário clica em "Atualizar".
  useEffect(() => {
    void window.api.extrasLoot(5).then((r) => ('error' in r ? setError(r.error) : setData(r)))
  }, [])

  const rows = (data?.rows ?? []).filter((r) => kind === 'all' || r.kind === kind)
  return (
    <div className="space-y-3 text-sm">
      <section className="panel flex flex-wrap items-center gap-2">
        <span>Vale pelo menos</span>
        <input
          className="input w-20"
          inputMode="decimal"
          value={minEx}
          onChange={(e) => setMinEx(e.target.value)}
        />
        <span>Exalted</span>
        <select
          className="input w-auto"
          value={kind}
          onChange={(e) => setKind(e.target.value as typeof kind)}
        >
          <option value="all">Tudo</option>
          <option value="stackable">Currency e itens de troca</option>
          <option value="unique">Únicos</option>
        </select>
        <button className="btn" disabled={loading} onClick={() => void load()}>
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Atualizar
        </button>
        {data && (
          <button
            className="btn"
            onClick={() => {
              void navigator.clipboard.writeText(data.filterSnippet)
              setCopied(true)
              setTimeout(() => setCopied(false), 2000)
            }}
          >
            <Copy size={14} /> {copied ? 'Copiado!' : 'Copiar trecho de filtro'}
          </button>
        )}
      </section>
      {error && <p className="text-red-400">{error}</p>}
      {data && (
        <>
          <p className="text-xs text-poe-muted">
            {data.rows.length} itens · poe.ninja ({data.league}) de {when(data.fetchedAt)}
            {data.stale ? ' · sem conexão, valores salvos' : ''}. Só entra o que tem mercado (volume ou
            anúncios suficientes). O trecho de filtro é para você colar no seu filtro, se quiser: o app não
            altera nada.
          </p>
          <table className="w-full text-xs [&_td]:px-2 [&_td]:whitespace-nowrap [&_td:first-child]:whitespace-normal [&_th]:px-2">
            <thead className="text-left text-poe-muted">
              <tr>
                <th className="py-1 font-normal">Item</th>
                <th className="font-normal">Categoria</th>
                <th className="font-normal">Valor</th>
                <th className="font-normal">Mercado</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={`${r.kind}|${r.name}|${r.category}`} className="border-t border-poe-border/40">
                  <td className="py-1">
                    {r.name}
                    {r.kind === 'unique' && <span className="text-poe-muted"> · {r.baseType}</span>}
                  </td>
                  <td>{r.category}</td>
                  <td>
                    {ex(r.valueExalted)} <span className="text-poe-muted">({div(r.valueDivine)})</span>
                  </td>
                  <td className="text-poe-muted">
                    {r.listings !== undefined
                      ? `${r.listings} anúncios`
                      : r.volumeDivine !== undefined
                        ? `${div(r.volumeDivine)} negociados`
                        : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  )
}

// ---------- Wishlist ----------

export function Wishlist(): React.JSX.Element {
  const [entries, setEntries] = useState<WishlistEntry[]>()
  const [busy, setBusy] = useState<number | 'all'>()
  const [msg, setMsg] = useState<string>()
  const [form, setForm] = useState({
    label: '',
    name: '',
    type: '',
    amount: '',
    currency: 'divine' as WishCurrency
  })

  useEffect(() => {
    void window.api.extrasWishlist().then(setEntries)
    return window.api.onExtrasWishProgress(setMsg)
  }, [])

  const apply = (r: WishlistEntry[] | { error: string }) => {
    if ('error' in r) setMsg(r.error)
    else {
      setEntries(r)
      setMsg(undefined)
    }
  }
  const maxPrice = () => ({ amount: parseNum(form.amount), currency: form.currency })

  return (
    <div className="space-y-3 text-sm">
      <section className="panel space-y-2">
        <h3 className="font-display text-poe-gold">Novo desejo</h3>
        <div className="flex flex-wrap gap-2">
          <input
            className="input min-w-0 flex-1"
            placeholder="Nome do único (ex.: Headhunter)"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
          <input
            className="input min-w-0 flex-1"
            placeholder="Base (ex.: Leather Belt, Divine Orb)"
            value={form.type}
            onChange={(e) => setForm({ ...form, type: e.target.value })}
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span>Avisar até</span>
          <input
            className="input w-24"
            inputMode="decimal"
            placeholder="preço"
            value={form.amount}
            onChange={(e) => setForm({ ...form, amount: e.target.value })}
          />
          <select
            className="input w-auto"
            value={form.currency}
            onChange={(e) => setForm({ ...form, currency: e.target.value as WishCurrency })}
          >
            <option value="divine">Divine</option>
            <option value="exalted">Exalted</option>
            <option value="chaos">Chaos</option>
          </select>
          <button
            className="btn-primary"
            onClick={async () => {
              apply(
                await window.api.extrasWishAdd({
                  label: form.label,
                  name: form.name,
                  type: form.type,
                  maxPrice: maxPrice()
                })
              )
              setForm({ ...form, name: '', type: '' })
            }}
          >
            Adicionar
          </button>
          <button
            className="btn"
            title="Usa a mesma busca (com os mods) do último item consultado pelo atalho"
            onClick={async () => apply(await window.api.extrasWishFromLast(maxPrice()))}
          >
            Do último price check
          </button>
        </div>
        <p className="text-xs text-poe-muted">
          O app só busca quando você clica em “Verificar”, respeitando o limite do trade. “Verificar todos”
          faz no máximo o número de buscas definido em Configurações (as mais antigas primeiro). A compra é
          sempre feita por você.
        </p>
      </section>

      <div className="flex items-center gap-2">
        <button
          className="btn"
          disabled={busy !== undefined || !entries?.length}
          onClick={async () => {
            setBusy('all')
            const r = await window.api.extrasWishCheckAll()
            setBusy(undefined)
            if ('error' in r) setMsg(r.error)
            else {
              setEntries(r.entries)
              setMsg(
                r.skipped
                  ? `${r.skipped} ficaram para o próximo clique (limite de buscas por pedido).`
                  : undefined
              )
            }
          }}
        >
          <Search size={14} /> Verificar todos
        </button>
        {msg && <span className="text-xs text-poe-muted">{msg}</span>}
      </div>

      {entries?.length === 0 && <p className="text-poe-muted">Nenhum desejo ainda.</p>}
      {entries?.map((e) => {
        const c = e.lastCheck
        return (
          <section key={e.id} className={`panel space-y-1 ${c?.hits.length ? 'border-emerald-500/60' : ''}`}>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{e.label}</span>
              <span className="chip">
                até {e.maxPrice.amount} {e.maxPrice.currency}
              </span>
              {c?.hits.length ? (
                <span className="chip border-emerald-500/60 text-emerald-400">
                  {c.hits.length} abaixo do preço!
                </span>
              ) : null}
              <span className="flex-1" />
              <button
                className="btn"
                disabled={busy !== undefined}
                onClick={async () => {
                  setBusy(e.id)
                  apply(await window.api.extrasWishCheck(e.id))
                  setBusy(undefined)
                }}
              >
                <RefreshCw size={14} className={busy === e.id ? 'animate-spin' : ''} /> Verificar
              </button>
              {c?.tradeUrl && (
                <button className="btn" onClick={() => void window.api.openExternal(c.tradeUrl!)}>
                  <ExternalLink size={14} /> Trade
                </button>
              )}
              <button
                className="p-1 text-poe-muted hover:text-red-400"
                title="Remover"
                onClick={async () => setEntries(await window.api.extrasWishRemove(e.id))}
              >
                <Trash2 size={14} />
              </button>
            </div>
            {c ? (
              <div className="text-xs">
                <div className="text-poe-muted">
                  Verificado em {when(c.checkedAt)} · {c.total} anúncio(s) · mais barato:{' '}
                  {c.cheapest ? `${c.cheapest.amount} ${c.cheapest.currencyName}` : '—'}
                </div>
                {c.hits.length > 5 && (
                  <div className="text-poe-muted">Os 5 mais baratos de {c.hits.length} abaixo do preço:</div>
                )}
                {c.hits.slice(0, 5).map((h, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <span className="text-emerald-400">
                      {h.amount} {h.currencyName}
                    </span>
                    <span className="text-poe-muted">({div(h.divine)})</span>
                    {h.whisper && (
                      <button
                        className="text-poe-muted hover:text-poe-gold"
                        title="Copiar a mensagem para colar no chat do jogo (o app não envia)"
                        onClick={() => void navigator.clipboard.writeText(h.whisper!)}
                      >
                        <Copy size={12} />
                      </button>
                    )}
                  </div>
                ))}
                {c.notes.map((n) => (
                  <div key={n} className="text-poe-muted">
                    {n}
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-xs text-poe-muted">Ainda não verificado.</div>
            )}
          </section>
        )
      })}
    </div>
  )
}

// ---------- Exportar ----------

/** Botão "Exportar CSV" (sessões de farm ou diário de craft). Abre a janela de salvar. */
export function CsvExportButton({ which }: { which: 'farm' | 'craft' }): React.JSX.Element {
  const [msg, setMsg] = useState<string>()
  const run = async () => {
    const r = await window.api.extrasExportCsv(which)
    if ('error' in r) setMsg(r.error)
    else setMsg(r.path ? `${r.count} registro(s) salvos em ${r.path}` : undefined)
  }
  return (
    <span className="inline-flex items-center gap-2">
      <button
        className="btn"
        title="Gera um .csv que abre no Excel ou no Google Planilhas"
        onClick={() => void run()}
      >
        <Download size={14} /> Exportar planilha (CSV)
      </button>
      {msg && <span className="text-xs text-poe-muted">{msg}</span>}
    </span>
  )
}
