/**
 * Aba "Crafting" (Fase 5). O app só calcula: quem usa a currency no jogo é você.
 */
import { useCallback, useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import type { CraftingInfo, CraftItem, CraftTarget, OddsRow, PoolView } from '../../shared/crafting'
import type { CraftTargetStatus } from '../../shared/ipc'
import { CraftJournalView } from '../components/crafting/CraftJournalView'
import { CraftOdds } from '../components/crafting/CraftOdds'
import { CraftPaths } from '../components/crafting/CraftPaths'
import { CraftPool } from '../components/crafting/CraftPool'
import { CraftRecommend } from '../components/crafting/CraftRecommend'
import { CraftSetup } from '../components/crafting/CraftSetup'
import { CraftSimple } from '../components/crafting/CraftSimple'
import { EstimateBadge } from '../components/crafting/craftUi'

type Sub = 'craft' | 'pool' | 'recommend' | 'journal'
const SUBS: Array<{ id: Sub; label: string }> = [
  { id: 'craft', label: 'Craftar' },
  { id: 'pool', label: 'Mods possíveis' },
  { id: 'recommend', label: 'O que craftar?' },
  { id: 'journal', label: 'Diário' }
]

const START: CraftItem = { base: 'Gold Ring', itemLevel: 82, rarity: 'normal', mods: [] }

export function CraftingPage({ onOpenUpgrade }: { onOpenUpgrade: () => void }): React.JSX.Element {
  const [sub, setSub] = useState<Sub>('craft')
  // Modo simples (padrão) ou detalhado; fica lembrado entre aberturas do app.
  const [detailed, setDetailed] = useState(() => localStorage.getItem('craftMode') === 'detailed')
  const setMode = (d: boolean) => {
    localStorage.setItem('craftMode', d ? 'detailed' : 'simple')
    setDetailed(d)
  }
  const [info, setInfo] = useState<CraftingInfo>()
  const [item, setItem] = useState<CraftItem>(START)
  const [targets, setTargets] = useState<CraftTarget[]>([])
  const [pool, setPool] = useState<PoolView>()
  const [poolAction, setPoolAction] = useState<{ currency: string; omens?: string[] }>()
  // Resultado da calculadora, marcado com a chave (item + objetivo) que o gerou.
  const [odds, setOdds] = useState<{
    key: string
    rows?: OddsRow[]
    perDivine?: number
    status?: CraftTargetStatus[]
    error?: string
  }>()
  const oddsKey = JSON.stringify([item, targets])
  const oddsLoading = targets.length > 0 && odds?.key !== oddsKey
  const currentOdds = targets.length > 0 && odds?.key === oddsKey ? odds : undefined
  const [reimport, setReimport] = useState<string>()

  const loadInfo = useCallback(() => void window.api.craftingInfo().then(setInfo), [])
  useEffect(loadInfo, [loadInfo])
  useEffect(() => window.api.onCraftingReimportProgress((m) => setReimport(m)), [])

  const loadPool = useCallback(() => {
    void window.api.craftingPool(item, poolAction).then(setPool)
  }, [item, poolAction])
  useEffect(loadPool, [loadPool])

  useEffect(() => {
    if (!targets.length) return
    let cancelled = false
    void window.api.craftingOdds(item, targets).then((r) => {
      if (cancelled) return
      setOdds({
        key: JSON.stringify([item, targets]),
        ...(r.rows ? { rows: r.rows } : {}),
        ...(r.exaltedPerDivine ? { perDivine: r.exaltedPerDivine } : {}),
        ...(r.status ? { status: r.status } : {}),
        ...(r.error ? { error: r.error } : {})
      })
    })
    return () => {
      cancelled = true
    }
  }, [item, targets])

  const runReimport = async () => {
    setReimport('Começando…')
    const r = await window.api.craftingReimport()
    setReimport(r.error ? `Erro: ${r.error}` : 'Dados atualizados.')
    loadInfo()
    loadPool()
  }

  if (!info) return <p className="text-poe-muted">Carregando dados de crafting…</p>

  return (
    <div className="space-y-4">
      <nav className="flex flex-wrap items-center gap-1 border-b border-poe-border pb-2">
        {SUBS.map((s) => (
          <button
            key={s.id}
            className={`subtab ${sub === s.id ? 'subtab-active' : ''}`}
            onClick={() => setSub(s.id)}
          >
            {s.label}
          </button>
        ))}
        <div className="ml-auto flex items-center gap-2 text-xs text-poe-muted">
          <EstimateBadge info={info} />
          <span title={`Importado em ${new Date(info.dataVersion.importedAt).toLocaleString('pt-BR')}`}>
            {info.modsCount.toLocaleString('pt-BR')} mods · {info.bases.length} bases
          </span>
          <button
            className="btn py-0.5 text-xs"
            onClick={() => void runReimport()}
            title="Baixa de novo da API da poe2wiki (com pausas). Seus pesos não são tocados."
          >
            <RefreshCw size={12} /> Atualizar da poe2wiki
          </button>
        </div>
      </nav>
      {reimport && <p className="text-xs text-poe-muted">{reimport}</p>}

      {sub === 'craft' && (
        <div className="space-y-4">
          <div className="flex items-center gap-1 text-sm">
            <button className={`subtab ${!detailed ? 'subtab-active' : ''}`} onClick={() => setMode(false)}>
              Modo simples
            </button>
            <button className={`subtab ${detailed ? 'subtab-active' : ''}`} onClick={() => setMode(true)}>
              Modo detalhado
            </button>
          </div>
          <CraftSetup
            info={info}
            item={item}
            targets={targets}
            {...(pool ? { pool } : {})}
            {...(currentOdds?.status ? { status: currentOdds.status } : {})}
            onItem={setItem}
            onTargets={setTargets}
          />
          {!detailed && (
            <CraftSimple info={info} item={item} targets={targets} onDetails={() => setMode(true)} />
          )}
          {detailed && (
            <>
              <section className="panel space-y-2">
                <div className="flex items-center gap-2">
                  <h2 className="font-display text-lg text-poe-gold">Próximo passo</h2>
                  <EstimateBadge info={info} />
                </div>
                <CraftOdds
                  {...(currentOdds?.rows ? { rows: currentOdds.rows } : {})}
                  {...(currentOdds?.perDivine ? { exaltedPerDivine: currentOdds.perDivine } : {})}
                  {...(currentOdds?.error ? { error: currentOdds.error } : {})}
                  loading={oddsLoading}
                  hasTargets={targets.length > 0}
                />
              </section>
              <section className="space-y-2">
                <h2 className="font-display text-lg text-poe-gold">Caminhos</h2>
                <CraftPaths item={item} targets={targets} onOpenUpgrade={onOpenUpgrade} />
              </section>
            </>
          )}
        </div>
      )}
      {sub === 'pool' && (
        <CraftPool
          info={info}
          item={item}
          {...(pool ? { pool } : {})}
          action={poolAction}
          onAction={setPoolAction}
          onItem={setItem}
          onChanged={() => {
            loadInfo()
            loadPool()
          }}
        />
      )}
      {sub === 'recommend' && (
        <CraftRecommend
          onOpenUpgrade={onOpenUpgrade}
          onCraft={(i, t) => {
            setItem(i)
            setTargets(t)
            setSub('craft')
          }}
        />
      )}
      {sub === 'journal' && <CraftJournalView />}

      <p className="flex items-center gap-1 text-[11px] text-poe-muted">
        Regras das currencies: currency-rules.json (patch {info.rulesVersion.patch}, conferido em{' '}
        {info.rulesVersion.checkedAt}) ·{' '}
        <button className="underline" onClick={() => void window.api.craftingOpenFile('rules')}>
          abrir
        </button>
      </p>
    </div>
  )
}
