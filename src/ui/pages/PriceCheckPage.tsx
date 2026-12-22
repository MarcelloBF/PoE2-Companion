/**
 * Price check na janela principal: mostra o último resultado do atalho e
 * permite colar o texto de um item manualmente (útil para testar sem o jogo).
 */
import { useEffect, useState } from 'react'
import type { OverlayState } from '../../shared/ipc'
import { PriceCheckResult } from '../components/PriceCheckResult'

export function PriceCheckPage({ hotkey }: { hotkey: string }): React.JSX.Element {
  const [text, setText] = useState('')
  const [state, setState] = useState<OverlayState | null>(null)
  const [busy, setBusy] = useState(false)

  // Resultados vindos do atalho também aparecem aqui.
  useEffect(() => window.api.onPriceChecked(setState), [])

  async function check() {
    if (!text.trim()) return
    setBusy(true)
    setState({ status: 'loading' })
    try {
      setState(await window.api.priceCheckText(text))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid gap-6 md:grid-cols-2">
      <section className="space-y-3">
        <p className="text-sm text-poe-muted">
          No jogo, passe o mouse sobre um item e aperte{' '}
          <kbd className="rounded bg-stone-800 px-1">{hotkey}</kbd>. Ou cole aqui o texto de um item (copiado
          com Ctrl+C ou Ctrl+Alt+C):
        </p>
        <textarea
          className="input h-72 font-mono text-xs"
          placeholder={'Item Class: Rings\nRarity: Rare\n...'}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <button className="btn-primary" disabled={busy || !text.trim()} onClick={() => void check()}>
          {busy ? 'Consultando…' : 'Ver preço'}
        </button>
      </section>
      <section className="panel">
        {state ? (
          <PriceCheckResult state={state} onState={setState} />
        ) : (
          <p className="text-sm text-poe-muted">O resultado aparece aqui.</p>
        )}
      </section>
    </div>
  )
}
