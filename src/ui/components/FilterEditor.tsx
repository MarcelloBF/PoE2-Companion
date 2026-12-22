/**
 * Lista de filtros do trade: marcar, desmarcar e ajustar o mínimo, depois buscar (1 busca).
 * Os botões − e + existem porque o overlay do jogo não recebe o teclado (não tira o foco do jogo).
 */
import { useState } from 'react'
import { ListFilter, LoaderCircle, Minus, Plus, Search } from 'lucide-react'
import { Translator } from '../../i18n/translator'
import type { ParsedItem } from '../../parser/types'
import { stepMin } from '../../shared/filterStep'
import type { EditableFilter, FilterChoice, PriceResult } from '../../shared/price'

const translator = new Translator()

export function FilterEditor(props: {
  item: ParsedItem
  price: PriceResult
  busy: boolean
  /** false no overlay do jogo, que não recebe o teclado. */
  canType: boolean
  onSearch: (choices: FilterChoice[]) => void
}): React.JSX.Element {
  const { item, price, busy, canType, onSearch } = props
  const [list, setList] = useState<EditableFilter[]>(price.editable ?? [])
  const mods = list.filter((f) => f.group === 'mod')
  const extras = list.filter((f) => f.group === 'item')
  const count = list.filter((f) => f.enabled).length

  const change = (id: string, patch: Partial<EditableFilter>) =>
    setList((l) => l.map((f) => (f.id === id ? { ...f, ...patch } : f)))

  const row = (f: EditableFilter) => (
    <FilterRow
      key={f.id}
      filter={f}
      label={f.group === 'mod' ? modLabel(item, f.label) : f.label}
      canType={canType}
      onChange={(patch) => change(f.id, patch)}
    />
  )

  return (
    <div className="space-y-2 rounded-lg border border-poe-border bg-black/20 p-2">
      <p className="text-[11px] text-poe-muted">
        Tudo que estiver marcado é obrigatório. Deixe só o que faz o item valer.
      </p>
      {mods.length > 0 && <ul className="space-y-0.5">{mods.map(row)}</ul>}
      {price.ignoredMods && price.ignoredMods.length > 0 && (
        <p className="text-[11px] text-amber-300">O trade não filtra: {price.ignoredMods.join('; ')}</p>
      )}
      {extras.length > 0 && (
        <ul className="space-y-0.5 border-t border-poe-border/60 pt-1.5">{extras.map(row)}</ul>
      )}
      <button
        className="btn-primary w-full"
        disabled={busy || count === 0}
        title="Gasta 1 busca no trade"
        onClick={() => onSearch(list.map(({ id, enabled, min }) => ({ id, enabled, min })))}
      >
        {busy ? <LoaderCircle size={15} className="animate-spin" /> : <Search size={15} />}
        {busy ? 'Buscando…' : count === 0 ? 'Marque pelo menos 1 filtro' : `Buscar com ${count} filtro(s)`}
      </button>
    </div>
  )
}

export function FilterToggle(props: { open: boolean; onToggle: () => void }): React.JSX.Element {
  return (
    <button className="btn w-full justify-center" aria-expanded={props.open} onClick={props.onToggle}>
      <ListFilter size={14} /> {props.open ? 'Esconder filtros' : 'Escolher filtros'}
    </button>
  )
}

/** Mesmo texto em português que aparece na descrição do item. */
function modLabel(item: ParsedItem, text: string): string {
  const mod = [...item.implicits, ...item.explicits].find((m) => m.text === text)
  return mod ? translator.translateMod(mod).text : text
}

function FilterRow(props: {
  filter: EditableFilter
  label: string
  canType: boolean
  onChange: (patch: Partial<EditableFilter>) => void
}) {
  const { filter: f, label, canType, onChange } = props
  const hasValue = f.value !== undefined
  // Mexer no valor de um filtro desmarcado também o marca.
  const setMin = (min: number | undefined) => onChange({ min, enabled: true })
  return (
    <li className={`flex items-center gap-2 text-xs ${f.enabled ? '' : 'opacity-60'}`}>
      <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 py-0.5">
        <input
          type="checkbox"
          className="shrink-0 accent-poe-gold"
          checked={f.enabled}
          onChange={(e) => onChange({ enabled: e.target.checked })}
        />
        <span className="break-words">{label}</span>
      </label>
      {hasValue && (
        <span className="flex shrink-0 items-center gap-1" title={`No seu item: ${f.value}`}>
          <button
            className="btn px-1 py-0.5"
            aria-label={`Diminuir mínimo de ${label}`}
            onClick={() => setMin(stepMin(f.min ?? 0, f.value!, -1))}
          >
            <Minus size={11} />
          </button>
          {canType ? (
            <input
              type="number"
              min={0}
              step="any"
              className="input w-16 px-1 py-0.5 text-center text-xs"
              aria-label={`Mínimo de ${label}`}
              value={f.min ?? ''}
              onChange={(e) =>
                setMin(e.target.value === '' ? undefined : Math.max(0, Number(e.target.value)))
              }
            />
          ) : (
            <span className="w-10 text-center tabular-nums">{f.min ?? '—'}</span>
          )}
          <button
            className="btn px-1 py-0.5"
            aria-label={`Aumentar mínimo de ${label}`}
            onClick={() => setMin(stepMin(f.min ?? 0, f.value!, 1))}
          >
            <Plus size={11} />
          </button>
        </span>
      )}
    </li>
  )
}
