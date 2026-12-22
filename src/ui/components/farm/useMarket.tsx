/**
 * Carga do mercado compartilhada pelas sub-abas "Ideias" e "Mercado" (um só pedido,
 * que o processo principal serve do cache do poe.ninja).
 */
import { useCallback, useState } from 'react'
import type { MarketOverview } from '../../../shared/farm'
import { button, panel } from './format'

export interface MarketState {
  market?: MarketOverview
  loading: boolean
  error?: string
  load: () => Promise<void>
}

export function useMarket(): MarketState {
  const [market, setMarket] = useState<MarketOverview>()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string>()
  const load = useCallback(async () => {
    setLoading(true)
    setError(undefined)
    try {
      const r = await window.api.getMarket()
      if (r.error) setError(r.error)
      if (r.market) setMarket(r.market)
    } finally {
      setLoading(false)
    }
  }, [])
  return { market, loading, error, load }
}

/** Mostra o botão "Carregar mercado" até haver dados; depois, o conteúdo. */
export function MarketGate({
  state,
  children
}: {
  state: MarketState
  children: (market: MarketOverview) => React.ReactNode
}): React.JSX.Element {
  if (state.market) return <>{children(state.market)}</>
  return (
    <section className={panel}>
      <p className="mb-3 text-poe-muted">
        Preços do poe.ninja para todas as categorias (currency, fragmentos, mecânicas e únicos). A primeira
        carga busca cerca de 24 listas; depois tudo vem do cache (mínimo 15 min).
      </p>
      <button className={button} disabled={state.loading} onClick={() => void state.load()}>
        {state.loading ? 'Carregando…' : 'Carregar mercado'}
      </button>
      {state.error && <p className="mt-2 text-red-400">{state.error}</p>}
    </section>
  )
}
