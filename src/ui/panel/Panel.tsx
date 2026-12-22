/**
 * Painel por cima do jogo (janela "#panel"). Abas: Build (o que falta e weapon sets), Craft
 * (último plano do modo simples, com caixinhas para marcar os passos), Árvore e Mercado. Só mostra informação.
 */
import { useEffect, useState } from 'react'
import { Hammer, Network, Swords, TrendingUp, X } from 'lucide-react'
import type { BuildComparison } from '../../shared/build'
import type { CraftPlanSummary } from '../../shared/panel'
import { GapRow } from '../components/BuildStatus'
import { Market } from '../components/extras/Market'
import { TreePanel } from '../components/tree/TreePanel'
import { WeaponSets } from '../components/tree/WeaponSets'
import type { PassiveTreeData } from '../../shared/tree'

type PanelTab = 'build' | 'craft' | 'tree' | 'market'
const TABS: Array<{ id: PanelTab; label: string; icon: typeof Swords }> = [
  { id: 'build', label: 'Build', icon: Swords },
  { id: 'craft', label: 'Craft', icon: Hammer },
  { id: 'tree', label: 'Árvore', icon: Network },
  { id: 'market', label: 'Mercado', icon: TrendingUp }
]

export function Panel(): React.JSX.Element {
  const [tab, setTab] = useState<PanelTab>(() => (localStorage.getItem('panelTab') as PanelTab) || 'build')
  // Muda a cada vez que o painel abre: as abas recarregam os dados.
  const [opened, setOpened] = useState(0)

  useEffect(() => {
    document.documentElement.style.background = 'transparent'
    document.body.style.background = 'transparent'
    const off = window.api.onPanelShown(() => setOpened((n) => n + 1))
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') void window.api.closePanel()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      off()
      window.removeEventListener('keydown', onKey)
    }
  }, [])

  const choose = (t: PanelTab) => {
    localStorage.setItem('panelTab', t)
    setTab(t)
  }

  return (
    <div className="h-screen p-1">
      <div className="flex h-full flex-col overflow-hidden rounded-xl border border-poe-border-strong bg-poe-bg/95 text-poe-text shadow-2xl shadow-black/70">
        <div
          className="flex items-center gap-1 border-b border-poe-border bg-black/30 px-2 py-1.5"
          style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}
        >
          <span className="mr-2 pl-1 text-xs font-semibold text-poe-gold">PoE2 Companion</span>
          <div className="flex gap-1" style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}>
            {TABS.map((t) => (
              <button
                key={t.id}
                className={`subtab flex items-center gap-1 py-1 text-xs ${tab === t.id ? 'subtab-active' : ''}`}
                onClick={() => choose(t.id)}
              >
                <t.icon size={13} /> {t.label}
              </button>
            ))}
          </div>
          <span className="ml-auto mr-1 text-[10px] text-poe-muted">arraste aqui · Esc fecha</span>
          <button
            className="rounded px-1 text-poe-muted hover:text-poe-text"
            style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
            title="Fechar (Esc ou o atalho do painel)"
            onClick={() => void window.api.closePanel()}
          >
            <X size={16} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-3">
          {tab === 'build' && <BuildTab key={opened} />}
          {tab === 'craft' && <CraftTab key={opened} />}
          {tab === 'tree' && <TreePanel key={opened} compact />}
          {tab === 'market' && <Market key={opened} compact />}
        </div>
      </div>
    </div>
  )
}

function BuildTab(): React.JSX.Element {
  const [data, setData] = useState<BuildComparison>()
  const [tree, setTree] = useState<PassiveTreeData>()
  useEffect(() => {
    void window.api.compareBuilds().then(setData)
    void window.api.passiveTree().then(setTree)
  }, [])
  if (!data) return <p className="text-sm text-poe-muted">Carregando…</p>
  if (!data.character || !data.reference)
    return (
      <p className="text-sm text-poe-muted">
        Importe seu personagem e uma build de referência no app (Personagem → Minhas builds) para ver aqui o
        que falta.
      </p>
    )
  return (
    <div className="space-y-3">
      <p className="text-xs text-poe-muted">
        <b className="text-poe-text">{data.character.name}</b> comparado com{' '}
        <b className="text-poe-text">{data.reference.name}</b>
      </p>
      {data.gaps.length === 0 ? (
        <p className="text-sm text-green-400">Nada importante faltando em relação à referência.</p>
      ) : (
        <ul className="space-y-3">
          {data.gaps.map((g, i) => (
            <GapRow key={`${g.title}-${i}`} gap={g} />
          ))}
        </ul>
      )}
      {tree?.layout && <WeaponSets data={tree} compact />}
      <p className="text-[11px] text-poe-muted">Os nós da árvore que faltam estão na aba Árvore.</p>
    </div>
  )
}

function CraftTab(): React.JSX.Element {
  const [plan, setPlan] = useState<CraftPlanSummary | null>()
  const [done, setDone] = useState<Record<string, boolean>>({})

  useEffect(() => {
    void window.api.getCraftPlan().then((p) => {
      setPlan(p ?? null)
      setDone(
        p
          ? (JSON.parse(localStorage.getItem(`craftSteps:${p.savedAt}`) ?? '{}') as Record<string, boolean>)
          : {}
      )
    })
  }, [])

  if (plan === undefined) return <p className="text-sm text-poe-muted">Carregando…</p>
  if (plan === null)
    return (
      <p className="text-sm text-poe-muted">
        Nenhum plano ainda. No app, vá em <b>Crafting → Modo simples</b>, escolha a base e os mods e clique em{' '}
        <b>Calcular</b>. O melhor caminho aparece aqui para você seguir enquanto crafta.
      </p>
    )

  const toggle = (i: number) => {
    const next = { ...done, [i]: !done[i] }
    setDone(next)
    localStorage.setItem(`craftSteps:${plan.savedAt}`, JSON.stringify(next))
  }

  return (
    <div className="space-y-3 text-sm">
      <div>
        <div className="text-xs uppercase text-poe-muted">Item</div>
        <div className="font-medium">{plan.itemLabel}</div>
        <ul className="mt-1 text-xs text-poe-muted">
          {plan.targets.map((t, i) => (
            <li key={i}>• {t}</li>
          ))}
        </ul>
      </div>
      <div className="rounded-lg border border-poe-border bg-black/20 p-3">
        <div className="font-medium text-poe-gold-bright">{plan.pathTitle}</div>
        <div className="mt-1 flex gap-4 text-xs">
          <span>
            Custo esperado: <b className="text-poe-value">{plan.costText}</b>
          </span>
          <span>
            Chance: <b className="text-poe-value">{plan.chanceText}</b>
          </span>
        </div>
      </div>
      <div>
        <div className="mb-1 text-xs uppercase text-poe-muted">Passo a passo (marque o que já fez)</div>
        <ol className="space-y-1">
          {plan.checklist.map((c, i) => (
            <li key={i}>
              <label
                className={`flex cursor-pointer items-start gap-2 ${done[i] ? 'text-poe-muted line-through' : ''}`}
              >
                <input type="checkbox" className="mt-1" checked={!!done[i]} onChange={() => toggle(i)} />
                <span>
                  {i + 1}. {c}
                </span>
              </label>
            </li>
          ))}
        </ol>
      </div>
      <p className="text-[11px] text-poe-muted">
        Estimativa calculada em {new Date(plan.savedAt).toLocaleString('pt-BR')}. Você faz cada passo no jogo;
        o app não usa nada sozinho.
      </p>
    </div>
  )
}
