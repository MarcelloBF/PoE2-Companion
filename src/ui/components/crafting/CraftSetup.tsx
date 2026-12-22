/**
 * Item que vai ser craftado (do atalho, da área de transferência, da build ou escolhido à mão)
 * e o objetivo (mods desejados com tier mínimo, obrigatórios ou "bom ter").
 */
import { useEffect, useMemo, useState } from 'react'
import { ClipboardPaste, Crosshair, Plus, ScrollText, Trash2, X } from 'lucide-react'
import type { CraftingInfo, CraftItem, CraftRarity, CraftTarget, PoolView } from '../../../shared/crafting'
import type { CraftTargetStatus } from '../../../shared/ipc'
import { affixLabel, familiesFromPool, rarityLabel } from './craftUi'

interface Props {
  info: CraftingInfo
  item: CraftItem
  targets: CraftTarget[]
  pool?: PoolView
  status?: CraftTargetStatus[]
  onItem: (item: CraftItem) => void
  onTargets: (targets: CraftTarget[]) => void
}

export function CraftSetup({
  info,
  item,
  targets,
  pool,
  status,
  onItem,
  onTargets
}: Props): React.JSX.Element {
  const [message, setMessage] = useState<string>()
  const [baseFilter, setBaseFilter] = useState('')
  const [refSlots, setRefSlots] = useState<string[]>([])
  const [addFamily, setAddFamily] = useState('')

  useEffect(() => {
    void window.api.craftingReferenceSlots().then(setRefSlots)
  }, [])

  const families = useMemo(() => familiesFromPool(pool?.entries ?? []), [pool])
  const classes = useMemo(() => [...new Set(info.bases.map((b) => b.itemClass))].sort(), [info])
  const currentBase = info.bases.find((b) => b.name === item.base)
  const [itemClass, setItemClass] = useState(currentBase?.itemClass ?? 'Ring')
  const bases = info.bases.filter(
    (b) => b.itemClass === itemClass && b.name.toLowerCase().includes(baseFilter.toLowerCase())
  )

  const load = async (p: Promise<{ item?: CraftItem; unmatched?: string[]; error?: string }>) => {
    const r = await p
    if (r.error || !r.item) {
      setMessage(r.error ?? 'Não deu para ler o item.')
      return
    }
    onItem(r.item)
    const cls = info.bases.find((b) => b.name === r.item!.base)?.itemClass
    if (cls) setItemClass(cls)
    setMessage(
      r.unmatched?.length
        ? `Item carregado. Linhas não reconhecidas (ficaram de fora): ${r.unmatched.join('; ')}`
        : 'Item carregado.'
    )
  }

  const fromReference = async (slot: string) => {
    const r = await window.api.craftingFromReference(slot)
    if (r.error || !r.item) return setMessage(r.error)
    onItem(r.item)
    onTargets(r.targets ?? [])
    setMessage(
      `Objetivo copiado do item de ${slot} da build de referência (mesmos mods, tier igual ou melhor).`
    )
  }

  const famLabel = (family: string) => families.find((f) => f.family === family)
  const removeMod = (i: number) => onItem({ ...item, mods: item.mods.filter((_, j) => j !== i) })

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {/* Item */}
      <section className="panel space-y-3 text-sm">
        <h2 className="font-display text-lg text-poe-gold">Item</h2>
        <div className="flex flex-wrap gap-2">
          <button className="btn" onClick={() => void load(window.api.craftingFromLastItem())}>
            <Crosshair size={14} /> Último item do atalho
          </button>
          <button className="btn" onClick={() => void load(window.api.craftingFromClipboard())}>
            <ClipboardPaste size={14} /> Da área de transferência
          </button>
          {refSlots.length > 0 && (
            <select
              className="input"
              value=""
              onChange={(e) => e.target.value && void fromReference(e.target.value)}
            >
              <option value="">Objetivo da build de referência…</option>
              {refSlots.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          )}
        </div>
        <p className="text-xs text-poe-muted">
          No jogo, use o atalho de price check sobre o item (ele só copia o texto com Ctrl+C) e clique em
          “Último item do atalho”. Ou escolha a base à mão:
        </p>

        <div className="grid grid-cols-[1fr_1fr] gap-2">
          <label className="space-y-1">
            <span className="text-xs text-poe-muted">Tipo</span>
            <select className="input w-full" value={itemClass} onChange={(e) => setItemClass(e.target.value)}>
              {classes.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-xs text-poe-muted">Filtrar base</span>
            <input
              className="input w-full"
              value={baseFilter}
              onChange={(e) => setBaseFilter(e.target.value)}
            />
          </label>
          <label className="col-span-2 space-y-1">
            <span className="text-xs text-poe-muted">Base</span>
            <select
              className="input w-full"
              value={bases.some((b) => b.name === item.base) ? item.base : ''}
              onChange={(e) => e.target.value && onItem({ ...item, base: e.target.value, mods: [] })}
            >
              <option value="">Escolha…</option>
              {bases.map((b) => (
                <option key={b.name} value={b.name}>
                  {b.name} (nível {b.dropLevel})
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-xs text-poe-muted" title="Item level: limita quais mods podem vir">
              Nível do item
            </span>
            <input
              inputMode="decimal"

              className="input w-full"
              value={item.itemLevel}
              onChange={(e) =>
                onItem({ ...item, itemLevel: Math.max(1, Math.min(100, Number(e.target.value) || 1)) })
              }
            />
          </label>
          <label className="space-y-1">
            <span className="text-xs text-poe-muted">Raridade</span>
            <select
              className="input w-full"
              value={item.rarity}
              onChange={(e) => {
                const rarity = e.target.value as CraftRarity
                onItem({ ...item, rarity, mods: rarity === 'normal' ? [] : item.mods })
              }}
            >
              {(['normal', 'magic', 'rare'] as const).map((r) => (
                <option key={r} value={r}>
                  {rarityLabel(r)}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <span className="text-xs uppercase tracking-wide text-poe-muted">Mods do item</span>
            {pool && (
              <span className="text-xs text-poe-muted">
                Livres: {pool.open.prefix} prefixo(s) · {pool.open.suffix} sufixo(s)
              </span>
            )}
          </div>
          {pool?.itemMods.length ? (
            <ul className="space-y-1">
              {pool.itemMods.map((m, i) => (
                <li key={m.modId + i} className="flex items-center gap-2 rounded bg-black/20 px-2 py-1">
                  <span className="chip text-[10px]">{affixLabel(m.affix)}</span>
                  <span className="chip text-[10px]">T{m.tier}</span>
                  <span className="flex-1">{m.textPt ?? m.text}</span>
                  {m.fractured && <span className="text-[10px] text-amber-300">fraturado</span>}
                  <button
                    className="text-poe-muted hover:text-poe-bad"
                    title="Tirar"
                    onClick={() => removeMod(i)}
                  >
                    <X size={14} />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-poe-muted">
              Nenhum. Para montar à mão, use o botão “+” em Mods possíveis.
            </p>
          )}
        </div>
        {message && <p className="text-xs text-poe-muted">{message}</p>}
      </section>

      {/* Objetivo */}
      <section className="panel space-y-3 text-sm">
        <h2 className="font-display text-lg text-poe-gold">Objetivo</h2>
        <p className="text-xs text-poe-muted">
          Os mods que você quer, com o tier mínimo (T1 = melhor). Mods marcados com ★ estão no perfil da sua
          build.
        </p>
        <div className="flex gap-2">
          <select className="input flex-1" value={addFamily} onChange={(e) => setAddFamily(e.target.value)}>
            <option value="">Escolha um mod…</option>
            {families
              .filter((f) => !targets.some((t) => t.family === f.family))
              .map((f) => (
                <option key={f.family} value={f.family}>
                  {f.buildMod ? '★ ' : ''}
                  {affixLabel(f.affix)}: {f.label}
                </option>
              ))}
          </select>
          <button
            className="btn-primary"
            disabled={!addFamily}
            onClick={() => {
              const f = famLabel(addFamily)
              onTargets([
                ...targets,
                { family: addFamily, maxTier: Math.min(3, f?.tiers ?? 3), required: true }
              ])
              setAddFamily('')
            }}
          >
            <Plus size={14} /> Adicionar
          </button>
        </div>
        {targets.length === 0 ? (
          <p className="text-xs text-poe-muted">
            Nenhum objetivo ainda.{' '}
            {pool?.buildFamilies.length ? (
              <button
                className="text-poe-gold underline"
                onClick={() =>
                  onTargets(
                    pool.buildFamilies
                      .slice(0, 3)
                      .map((f) => ({ family: f.family, maxTier: Math.min(3, f.tiers), required: true }))
                  )
                }
              >
                <ScrollText size={12} className="inline" /> Usar os mods da build
              </button>
            ) : null}
          </p>
        ) : (
          <ul className="space-y-1.5">
            {targets.map((t, i) => {
              const f = famLabel(t.family)
              const st = status?.find((s) => s.target.family === t.family)
              const update = (patch: Partial<CraftTarget>) =>
                onTargets(targets.map((x, j) => (j === i ? { ...x, ...patch } : x)))
              return (
                <li
                  key={t.family}
                  className="flex flex-wrap items-center gap-2 rounded bg-black/20 px-2 py-1.5"
                >
                  <span
                    className={`w-2 shrink-0 text-center ${st?.met ? 'text-poe-good' : 'text-poe-muted'}`}
                  >
                    {st?.met ? '✓' : '•'}
                  </span>
                  <span className="min-w-0 basis-[calc(100%-1.5rem)]">
                    {f?.buildMod ? '★ ' : ''}
                    {f ? f.label : t.family}
                    {st?.modId && !st.met && (
                      <span className="ml-1 text-xs text-poe-bad">(tem T{st.tier}, pior que o pedido)</span>
                    )}
                  </span>
                  <select
                    className="input min-w-0 flex-1 py-0.5 text-xs"
                    value={t.maxTier}
                    onChange={(e) => update({ maxTier: Number(e.target.value) })}
                  >
                    {Array.from({ length: Math.max(1, f?.tiers ?? 8) }, (_, k) => k + 1).map((n) => (
                      <option key={n} value={n}>
                        T{n} ou melhor
                      </option>
                    ))}
                  </select>
                  <select
                    className="input min-w-0 flex-1 py-0.5 text-xs"
                    value={t.required ? 'req' : 'nice'}
                    onChange={(e) => update({ required: e.target.value === 'req' })}
                  >
                    <option value="req">Obrigatório</option>
                    <option value="nice">Bom ter</option>
                  </select>
                  <button
                    className="text-poe-muted hover:text-poe-bad"
                    onClick={() => onTargets(targets.filter((_, j) => j !== i))}
                  >
                    <Trash2 size={14} />
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </div>
  )
}
