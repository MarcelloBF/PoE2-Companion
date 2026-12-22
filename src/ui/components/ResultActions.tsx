/**
 * O que dá para fazer com o resultado do trade: abrir ou apertar a busca, ou escolher os
 * filtros. Cada clique de busca gasta 1 (ou nenhuma, se foi feita igual há pouco).
 */
import { useState } from 'react'
import { LoaderCircle, Undo2, ZoomIn, ZoomOut } from 'lucide-react'
import type { OverlayState } from '../../shared/ipc'
import { DEFAULT_SEARCH_LEVEL, type FilterChoice, type SearchLevel } from '../../shared/price'
import { FilterEditor, FilterToggle } from './FilterEditor'

const LEVEL_LABEL: Record<SearchLevel, string> = {
  0: 'Busca exata',
  1: 'Busca normal',
  2: 'Busca aberta'
}

export function ResultActions(props: {
  state: OverlayState & { status: 'result' }
  onState: (s: OverlayState) => void
  canType: boolean
}): React.JSX.Element | null {
  const { state, onState, canType } = props
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const [open, setOpen] = useState(false)
  const { text, price } = state
  const level = price.searchLevel
  if (!text || !price.editable) return null

  async function search(next: SearchLevel, choices?: FilterChoice[]) {
    setBusy(true)
    setError(undefined)
    try {
      const r = await window.api.refinePrice(text!, next, choices)
      // Se falhar (ex.: cota acabou), mantém o resultado que já estava na tela.
      if (r.status === 'error') setError(r.message)
      else onState({ ...r, note: state.note } as OverlayState)
    } catch {
      setError('A busca falhou. Tente de novo.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-2">
      {level !== undefined && (
        <div className="flex items-center gap-2">
          <button
            className="btn flex-1 justify-center"
            disabled={busy || level === 0}
            title="Só itens bem parecidos com o seu (gasta 1 busca)"
            onClick={() => void search((level - 1) as SearchLevel)}
          >
            <ZoomIn size={14} /> Mais exato
          </button>
          <span className="flex items-center gap-1 text-center text-[11px] text-poe-muted">
            {busy && <LoaderCircle size={12} className="animate-spin" />}
            {busy ? 'Buscando…' : LEVEL_LABEL[level]}
          </span>
          <button
            className="btn flex-1 justify-center"
            disabled={busy || level === 2}
            title="Aceita itens menos parecidos (gasta 1 busca)"
            onClick={() => void search((level + 1) as SearchLevel)}
          >
            <ZoomOut size={14} /> Mais aberto
          </button>
        </div>
      )}
      {price.custom && (
        <button
          className="btn w-full justify-center"
          disabled={busy}
          onClick={() => void search(DEFAULT_SEARCH_LEVEL)}
        >
          <Undo2 size={14} /> Voltar à busca normal
        </button>
      )}
      <FilterToggle open={open} onToggle={() => setOpen(!open)} />
      {open && (
        <FilterEditor
          // Resultado novo: a lista volta a mostrar os filtros daquela busca.
          key={`${level}|${price.custom}|${price.pricedAt}`}
          item={state.item}
          price={price}
          busy={busy}
          canType={canType}
          onSearch={(choices) => void search(DEFAULT_SEARCH_LEVEL, choices)}
        />
      )}
      {error && <p className="text-xs text-red-300">{error}</p>}
    </div>
  )
}
