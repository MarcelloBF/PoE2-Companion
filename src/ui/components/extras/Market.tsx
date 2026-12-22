/**
 * Preço → Mercado: cotações das currencies principais (quanto vale em Exalted e quantas
 * compram 1 Divine) e os itens mais negociados, com a imagem de cada um (poe.ninja).
 */
import { useEffect, useMemo, useState } from 'react'
import { ArrowDownRight, ArrowUpRight, RefreshCw, Search } from 'lucide-react'
import type { MarketRate, MarketSnapshot, TradedItem } from '../../../shared/market'

type State = MarketSnapshot | { error: string } | undefined

export function Market({ compact = false }: { compact?: boolean }): React.JSX.Element {
  const [data, setData] = useState<State>()
  const [loading, setLoading] = useState(true)
  const [category, setCategory] = useState('all')
  const [query, setQuery] = useState('')

  const load = () => {
    setLoading(true)
    void window.api.extrasMarket().then((r) => {
      setData(r)
      setLoading(false)
    })
  }
  useEffect(() => {
    void window.api.extrasMarket().then((r) => {
      setData(r)
      setLoading(false)
    })
  }, [])

  const snapshot = data && 'rates' in data ? data : undefined
  const categories = useMemo(() => {
    const m = new Map<string, string>()
    for (const i of snapshot?.traded ?? []) m.set(i.category, i.categoryLabel)
    return [...m]
  }, [snapshot])
  const items = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = (snapshot?.traded ?? []).filter(
      (i) => (category === 'all' || i.category === category) && (!q || i.name.toLowerCase().includes(q))
    )
    // Em "Tudo" sem busca, mostra só os 40 maiores.
    return category === 'all' && !q ? list.slice(0, 40) : list
  }, [snapshot, category, query])

  if (!data) return <p className="text-sm text-poe-muted">Carregando o mercado do poe.ninja…</p>
  if ('error' in data) return <p className="panel text-sm text-poe-bad">{data.error}</p>
  const maxVolume = Math.max(1, ...items.map((i) => i.volumeDivine))

  return (
    <div className="space-y-4">
      <section className="space-y-2">
        <div className="flex items-center gap-2">
          <h2 className="font-display text-lg text-poe-gold">Cotações</h2>
          <span className="text-xs text-poe-muted">
            {data.league} · atualizado às {new Date(data.fetchedAt).toLocaleTimeString('pt-BR')}
            {data.stale && ' (sem conexão: valores antigos)'}
          </span>
          <button
            className="btn ml-auto"
            disabled={loading}
            onClick={load}
            title="Usa o cache de 15+ min do poe.ninja"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} /> Atualizar
          </button>
        </div>
        <div className={`grid gap-2 ${compact ? 'grid-cols-2' : 'grid-cols-2 lg:grid-cols-4'}`}>
          {data.rates.map((r) => (
            <RateCard key={r.id} rate={r} />
          ))}
        </div>
      </section>

      <section className="panel space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-display text-lg text-poe-gold">Mais negociados</h2>
          <label className="ml-auto flex items-center gap-1 rounded-lg border border-poe-border bg-black/20 px-2 py-1 text-xs">
            <Search size={13} className="text-poe-muted" />
            <input
              className="w-36 bg-transparent outline-none placeholder:text-poe-muted"
              placeholder="Procurar item…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
        </div>
        <div className="flex flex-wrap gap-1">
          <Chip active={category === 'all'} onClick={() => setCategory('all')}>
            Tudo
          </Chip>
          {categories.map(([id, label]) => (
            <Chip key={id} active={category === id} onClick={() => setCategory(id)}>
              {label}
            </Chip>
          ))}
        </div>
        <ul className="divide-y divide-poe-border/50">
          {items.map((i, idx) => (
            <TradedRow key={`${i.category}-${i.id}`} item={i} rank={idx + 1} maxVolume={maxVolume} />
          ))}
          {items.length === 0 && <li className="py-3 text-sm text-poe-muted">Nada encontrado.</li>}
        </ul>
        <p className="text-[11px] text-poe-muted">
          “Mais negociados” = maior volume no exchange segundo o poe.ninja (valor total trocado, em Divine).
          Não é a contagem exata de compras. Únicos ficam de fora: o poe.ninja não informa volume deles.
        </p>
      </section>
      {data.errors.length > 0 && (
        <p className="text-xs text-amber-300">Algumas categorias não carregaram: {data.errors.join(' · ')}</p>
      )}
    </div>
  )
}

function ItemImage({ src, size = 32 }: { src?: string; size?: number }) {
  if (!src) return <span className="inline-block rounded bg-white/5" style={{ width: size, height: size }} />
  return (
    <img src={src} alt="" width={size} height={size} loading="lazy" className="shrink-0 object-contain" />
  )
}

function num(n: number, digits = 2): string {
  if (n >= 100) return Math.round(n).toLocaleString('pt-BR')
  return n.toLocaleString('pt-BR', { maximumFractionDigits: n >= 10 ? 1 : digits })
}

function RateCard({ rate }: { rate: MarketRate }) {
  const isDivine = rate.id === 'divine'
  const isExalted = rate.id === 'exalted'
  return (
    <div className="panel flex items-center gap-3 px-3 py-2.5">
      <ItemImage src={rate.image} size={40} />
      <div className="min-w-0">
        <div className="truncate text-xs text-poe-muted">{rate.name}</div>
        <div className="font-display text-lg leading-tight text-poe-value">
          {isExalted ? `${num(rate.perDivine)} por Divine` : `${num(rate.exalted)} Exalted`}
        </div>
        <div className="flex items-center gap-1 text-[11px] text-poe-muted">
          {isDivine
            ? 'vale 1 Divine'
            : isExalted
              ? 'moeda base do trade'
              : rate.divine >= 1
                ? `vale ${num(rate.divine)} Divine`
                : `${num(rate.perDivine)} por Divine`}
          <Change value={rate.change7d} />
        </div>
      </div>
    </div>
  )
}

function TradedRow({ item, rank, maxVolume }: { item: TradedItem; rank: number; maxVolume: number }) {
  return (
    <li className="flex items-center gap-3 py-2 text-sm">
      <span className="w-5 text-right text-xs text-poe-muted">{rank}</span>
      <ItemImage src={item.image} />
      <div className="min-w-0 flex-1">
        <div className="truncate font-medium">{item.name}</div>
        <div className="flex items-center gap-2 text-[11px] text-poe-muted">
          <span>{item.categoryLabel}</span>
          <span className="h-1 w-24 overflow-hidden rounded bg-white/5">
            <span
              className="block h-full rounded bg-poe-accent/70"
              style={{ width: `${(item.volumeDivine / maxVolume) * 100}%` }}
            />
          </span>
          <span title="Volume negociado (valor em Divine)">vol. {num(item.volumeDivine, 0)} div</span>
        </div>
      </div>
      <div className="text-right">
        <div className="text-poe-value">{num(item.exalted)} Ex</div>
        <div className="flex items-center justify-end gap-1 text-[11px] text-poe-muted">
          {num(item.divine, 4)} Div <Change value={item.change7d} />
        </div>
      </div>
    </li>
  )
}

function Change({ value }: { value?: number }) {
  if (value === undefined || !Number.isFinite(value)) return null
  const up = value >= 0
  const Icon = up ? ArrowUpRight : ArrowDownRight
  return (
    <span
      className={`inline-flex items-center ${up ? 'text-poe-good' : 'text-poe-bad'}`}
      title="Variação em 7 dias"
    >
      <Icon size={11} />
      {Math.abs(value).toLocaleString('pt-BR', { maximumFractionDigits: 0 })}%
    </span>
  )
}

function Chip({
  active,
  onClick,
  children
}: {
  active: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button className={`subtab py-0.5 text-xs ${active ? 'subtab-active' : ''}`} onClick={onClick}>
      {children}
    </button>
  )
}
