/**
 * Conteúdo da janela de overlay. Recebe o estado do processo principal e
 * fecha com Esc ou no botão ×.
 */
import { useEffect, useState } from 'react'
import type { OverlayState } from '../../shared/ipc'
import { PriceCheckResult } from '../components/PriceCheckResult'

export function Overlay(): React.JSX.Element {
  const [state, setState] = useState<OverlayState>({ status: 'loading' })

  useEffect(() => {
    // A janela do overlay é transparente: só o painel aparece.
    document.documentElement.style.background = 'transparent'
    document.body.style.background = 'transparent'

    const unsubscribe = window.api.onOverlayState(setState)
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') void window.api.closeOverlay()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      unsubscribe()
      window.removeEventListener('keydown', onKey)
    }
  }, [])

  return (
    <div className="h-screen p-1">
      <div className="flex max-h-full flex-col overflow-hidden rounded-xl border border-poe-border-strong bg-poe-bg/95 text-poe-text shadow-2xl shadow-black/70">
        <div className="flex items-center justify-between border-b border-poe-border bg-black/30 px-3 py-1.5">
          <span className="font-display text-xs font-semibold tracking-wider text-poe-gold">
            PoE2 <span className="text-poe-muted">Companion</span>
          </span>
          <span className="ml-auto mr-2 text-[10px] text-poe-muted">Esc fecha</span>
          <button
            className="rounded px-1 text-lg leading-none text-poe-muted hover:text-poe-text"
            title="Fechar (Esc)"
            onClick={() => void window.api.closeOverlay()}
          >
            ×
          </button>
        </div>
        <div className="overflow-y-auto p-3">
          <PriceCheckResult state={state} onState={setState} canType={false} />
        </div>
      </div>
    </div>
  )
}
