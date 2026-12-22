/** Junta item + preço (ou carregando/erro) num só bloco, usado no overlay e na janela principal. */
import { CircleAlert, CircleCheck, LoaderCircle } from 'lucide-react'
import type { OverlayState } from '../../shared/ipc'
import { ItemView } from './ItemView'
import { PriceView } from './PriceView'
import { ResultActions } from './ResultActions'

export function PriceCheckResult({
  state,
  onState,
  canType = true
}: {
  state: OverlayState
  /** Troca o resultado mostrado quando o usuário abre ou aperta a busca. */
  onState: (s: OverlayState) => void
  /** false no overlay do jogo, que não recebe o teclado. */
  canType?: boolean
}): React.JSX.Element {
  return (
    <div className="space-y-3">
      {state.item && <ItemView item={state.item} />}
      {state.status === 'loading' && (
        <p className="flex items-center justify-center gap-2 py-2 text-sm text-poe-muted">
          <LoaderCircle size={16} className="animate-spin text-poe-gold" />
          {state.waitSeconds
            ? `Aguardando o limite do site de trade (${state.waitSeconds} s)…`
            : 'Consultando preços…'}
        </p>
      )}
      {state.status === 'error' && (
        <p className="flex gap-2 rounded-lg border border-red-900/70 bg-red-950/50 p-2.5 text-sm text-red-200">
          <CircleAlert size={16} className="mt-0.5 shrink-0" />
          {state.message}
        </p>
      )}
      {state.status === 'result' && state.note && (
        <p className="flex gap-2 rounded-lg border border-green-700/50 bg-green-900/25 px-2.5 py-1.5 text-xs text-green-300">
          <CircleCheck size={14} className="mt-px shrink-0" />
          {state.note}
        </p>
      )}
      {state.status === 'result' && (
        <PriceView
          price={state.price}
          actions={<ResultActions key={state.text} state={state} onState={onState} canType={canType} />}
        />
      )}
    </div>
  )
}
