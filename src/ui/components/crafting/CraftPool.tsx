/**
 * Pool de mods da base: prefixos e sufixos com tier, nível, peso estimado e chance de ser
 * o próximo mod. Permite corrigir o peso (grava em mods-overrides.json) e montar o item à mão.
 */
import { useMemo, useState } from 'react'
import { Plus, RotateCcw } from 'lucide-react'
import type { CraftingInfo, CraftItem, PoolView } from '../../../shared/crafting'
import { affixLabel, chance, EstimateBadge, modLabel } from './craftUi'

interface Props {
  info: CraftingInfo
  item: CraftItem
  pool?: PoolView
  action: { currency: string; omens?: string[] } | undefined
  onAction: (a: { currency: string; omens?: string[] } | undefined) => void
  onItem: (item: CraftItem) => void
  onChanged: () => void
}

export function CraftPool({
  info,
  item,
  pool,
  action,
  onAction,
  onItem,
  onChanged
}: Props): React.JSX.Element {
  const [side, setSide] = useState<'all' | 'prefix' | 'suffix'>('all')
  const [showBlocked, setShowBlocked] = useState(false)
  const [onlyBuild, setOnlyBuild] = useState(false)
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState<string>()
  const [draft, setDraft] = useState('')

  const rows = useMemo(() => {
    const q = search.toLowerCase()
    return (pool?.entries ?? []).filter(
      (e) =>
        (side === 'all' || e.affix === side) &&
        (showBlocked || !e.blocked) &&
        (!onlyBuild || e.buildMod) &&
        (!q || modLabel(e).toLowerCase().includes(q) || e.text.toLowerCase().includes(q))
    )
  }, [pool, side, showBlocked, onlyBuild, search])

  const addCurrencies = info.currencies.filter(
    (c) => !c.listOnly && ['transmute', 'augment', 'regal', 'alchemy', 'exalt', 'chaos'].includes(c.action)
  )
  const sideOmens = info.omens.filter((o) => o.appliesTo === 'exalt' && !o.listOnly)

  const saveWeight = async (modId: string, value: number | null) => {
    await window.api.craftingSetWeight(modId, value)
    setEditing(undefined)
    onChanged()
  }

  const addToItem = (modId: string) => {
    const rarity = item.rarity === 'normal' ? 'magic' : item.rarity
    onItem({ ...item, rarity, mods: [...item.mods, { modId }] })
  }

  if (!item.base) return <p className="text-sm text-poe-muted">Escolha uma base na aba Craftar.</p>

  return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <EstimateBadge info={info} />
        {pool && (
          <span className="text-xs text-poe-muted">
            Slots livres: {pool.open.prefix} prefixo(s), {pool.open.suffix} sufixo(s) · peso total disponível{' '}
            {pool.totalWeight.toLocaleString('pt-BR')}
          </span>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <select
          className="input w-auto"
          value={action?.currency ?? ''}
          onChange={(e) => onAction(e.target.value ? { currency: e.target.value } : undefined)}
          title="A chance muda com a currency (Greater/Perfect cortam mods de nível baixo)"
        >
          <option value="">Chance com: currency comum</option>
          {addCurrencies.map((c) => (
            <option key={c.name} value={c.name}>
              Chance com: {c.name}
            </option>
          ))}
        </select>
        {action?.currency.includes('Exalted') && (
          <select
            className="input w-auto"
            value={action.omens?.[0] ?? ''}
            onChange={(e) =>
              onAction({ currency: action.currency, ...(e.target.value ? { omens: [e.target.value] } : {}) })
            }
          >
            <option value="">Sem omen</option>
            {sideOmens.map((o) => (
              <option key={o.name}>{o.name}</option>
            ))}
          </select>
        )}
        <select
          className="input w-auto"
          value={side}
          onChange={(e) => setSide(e.target.value as typeof side)}
        >
          <option value="all">Prefixos e sufixos</option>
          <option value="prefix">Só prefixos</option>
          <option value="suffix">Só sufixos</option>
        </select>
        <input
          className="input w-auto"
          placeholder="Buscar…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <label className="flex items-center gap-1 text-xs">
          <input type="checkbox" checked={onlyBuild} onChange={(e) => setOnlyBuild(e.target.checked)} /> Só da
          build ★
        </label>
        <label className="flex items-center gap-1 text-xs">
          <input type="checkbox" checked={showBlocked} onChange={(e) => setShowBlocked(e.target.checked)} />{' '}
          Mostrar bloqueados
        </label>
        <button className="btn ml-auto" onClick={() => void window.api.craftingOpenFile('overrides')}>
          Abrir arquivo dos seus pesos
        </button>
      </div>

      <table className="w-full [&_td]:px-2 [&_td]:whitespace-nowrap [&_td:nth-child(3)]:whitespace-normal [&_th]:px-2">
        <thead className="text-left text-xs text-poe-muted">
          <tr>
            <th className="py-1 font-normal">Lado</th>
            <th className="font-normal">Tier</th>
            <th className="font-normal">Mod</th>
            <th className="font-normal">Nível</th>
            <th className="font-normal">Peso</th>
            <th className="font-normal">Chance</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {rows.map((e) => (
            <tr
              key={e.id}
              className={`border-t border-poe-border/40 ${e.blocked ? 'opacity-45' : ''} ${e.buildMod ? 'bg-poe-gold/[0.06]' : ''}`}
            >
              <td className="py-1 text-xs text-poe-muted">{affixLabel(e.affix)}</td>
              <td className="text-xs">T{e.tier}</td>
              <td>
                {e.buildMod && <span className="mr-1 text-poe-gold">★</span>}
                {modLabel(e)}
                {!e.textPt && <span className="ml-1 text-[10px] text-poe-muted">(sem tradução)</span>}
                <span className="ml-2 text-[11px] text-poe-muted">{e.name}</span>
                {e.blocked && <span className="block text-[11px] text-poe-bad">{e.blocked}</span>}
              </td>
              <td className="text-xs">{e.level}</td>
              <td className="text-xs">
                {editing === e.id ? (
                  <span className="flex items-center gap-1">
                    <input
                      autoFocus
                      inputMode="numeric"
                      className="input w-20 py-0.5"
                      value={draft}
                      onChange={(ev) => setDraft(ev.target.value)}
                      onKeyDown={(ev) => {
                        if (ev.key === 'Enter') void saveWeight(e.id, Number(draft) || 0)
                        if (ev.key === 'Escape') setEditing(undefined)
                      }}
                    />
                    <button
                      className="text-poe-gold"
                      onClick={() => void saveWeight(e.id, Number(draft) || 0)}
                    >
                      ok
                    </button>
                  </span>
                ) : (
                  <button
                    className={`underline decoration-dotted ${e.overridden ? 'text-amber-300' : ''}`}
                    title="Clique para corrigir o peso (estimativa)"
                    onClick={() => {
                      setEditing(e.id)
                      setDraft(String(e.weight))
                    }}
                  >
                    {e.weight.toLocaleString('pt-BR')}
                  </button>
                )}
                {e.overridden && editing !== e.id && (
                  <button
                    title="Voltar ao peso padrão"
                    className="ml-1 text-poe-muted"
                    onClick={() => void saveWeight(e.id, null)}
                  >
                    <RotateCcw size={11} />
                  </button>
                )}
              </td>
              <td className="text-xs">{e.blocked ? '—' : chance(e.chance)}</td>
              <td>
                {!e.blocked && (
                  <button
                    className="text-poe-muted hover:text-poe-gold"
                    title="Pôr este mod no item"
                    onClick={() => addToItem(e.id)}
                  >
                    <Plus size={14} />
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length === 0 && <p className="text-poe-muted">Nada com esses filtros.</p>}
    </div>
  )
}
