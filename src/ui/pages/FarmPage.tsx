/**
 * Aba "Farm" (Fase 4): sessão, estratégias, mercado e ranking.
 */
import { useCallback, useEffect, useState } from 'react'
import type { FarmOverview, FarmStrategy } from '../../shared/farm'
import { FarmIdeas } from '../components/farm/FarmIdeas'
import { MarketGate, useMarket } from '../components/farm/useMarket'
import { FarmMarket } from '../components/farm/FarmMarket'
import { FarmRanking } from '../components/farm/FarmRanking'
import { FarmSessionPanel } from '../components/farm/FarmSessionPanel'
import { FarmStrategies } from '../components/farm/FarmStrategies'
import { Loot } from '../components/extras/ExtrasParts'
import { SubTabs } from '../components/SubTabs'

export type FarmSub = 'session' | 'strategies' | 'ideas' | 'loot' | 'market' | 'ranking'
type Sub = FarmSub
const SUBS: Array<{ id: Sub; label: string }> = [
  { id: 'session', label: 'Sessão' },
  { id: 'strategies', label: 'Estratégias' },
  { id: 'ideas', label: 'Ideias do mercado' },
  { id: 'loot', label: 'Vale pegar do chão' },
  { id: 'market', label: 'Mercado' },
  { id: 'ranking', label: 'Ranking' }
]

export function FarmPage(props: { initialSub?: FarmSub }): React.JSX.Element {
  const [sub, setSub] = useState<Sub>(props.initialSub ?? 'session')
  const [overview, setOverview] = useState<FarmOverview>()
  const [error, setError] = useState<string>()
  const market = useMarket()
  // Rascunho de estratégia vindo das Ideias; a chave força o editor a abrir de novo.
  const [draft, setDraft] = useState<{ strategy: FarmStrategy; key: number }>()

  const refresh = useCallback(async () => {
    const r = await window.api.getFarmOverview()
    if (r.error) setError(r.error)
    else setError(undefined)
    if (r.overview) setOverview(r.overview)
  }, [])

  useEffect(() => {
    void window.api.getFarmOverview().then((r) => {
      if (r.error) setError(r.error)
      if (r.overview) setOverview(r.overview)
    })
    return window.api.onFarmChanged(() => void refresh())
  }, [refresh])

  return (
    <div className="space-y-4">
      <SubTabs
        tabs={SUBS}
        value={sub}
        onChange={(s) => {
          setSub(s)
          setDraft(undefined)
        }}
      />
      {error && <p className="text-red-400">{error}</p>}
      {sub === 'loot' ? (
        <Loot />
      ) : sub === 'market' ? (
        <MarketGate state={market}>
          {(m) => <FarmMarket market={m} loading={market.loading} load={market.load} />}
        </MarketGate>
      ) : !overview ? (
        <p className="text-poe-muted">Carregando…</p>
      ) : sub === 'session' ? (
        <FarmSessionPanel overview={overview} onChange={() => void refresh()} />
      ) : sub === 'strategies' ? (
        <FarmStrategies
          key={draft?.key ?? 0}
          overview={overview}
          draft={draft?.strategy}
          onChange={() => {
            setDraft(undefined)
            void refresh()
          }}
        />
      ) : sub === 'ideas' ? (
        <MarketGate state={market}>
          {(m) => (
            <FarmIdeas
              market={m}
              overview={overview}
              onCreate={(strategy) => {
                setDraft({ strategy, key: Date.now() })
                setSub('strategies')
              }}
            />
          )}
        </MarketGate>
      ) : (
        <FarmRanking overview={overview} />
      )}
    </div>
  )
}
