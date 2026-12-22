/**
 * Campo de atalho: clique em "Mudar", aperte as teclas, pronto. O atalho já fica
 * ativo na hora (sem precisar de "Salvar").
 */
import { useEffect, useState } from 'react'
import { Keyboard } from 'lucide-react'
import { acceleratorFromKey } from '../../shared/hotkey'
import type { Settings } from '../../shared/settings'

type Field = 'priceCheckHotkey' | 'lootHotkey' | 'panelHotkey'
const FIELDS: Field[] = ['priceCheckHotkey', 'lootHotkey', 'panelHotkey']

export function HotkeyRecorder(props: {
  field: Field
  settings: Settings
  onSaved: (s: Settings) => void
}): React.JSX.Element {
  const { field, settings } = props
  const value = settings[field]
  const others = FIELDS.filter((f) => f !== field).map((f) => settings[f])
  const [recording, setRecording] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string }>()

  useEffect(() => {
    if (!recording) return
    let done = false
    const finish = async (accelerator?: string) => {
      done = true
      setRecording(false)
      if (!accelerator) {
        await window.api.pauseHotkeys(false)
        setMessage(undefined)
        return
      }
      const result = await window.api.saveSettings({ [field]: accelerator })
      if (result.hotkeyError) {
        // Não deu para registrar (ex.: outro programa usa a tecla): volta ao anterior.
        const back = await window.api.saveSettings({ [field]: value })
        props.onSaved(back.settings)
        setMessage({ ok: false, text: result.hotkeyError })
      } else {
        props.onSaved(result.settings)
        setMessage({ ok: true, text: `Pronto! ${accelerator} já está funcionando.` })
      }
    }
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault()
      e.stopPropagation()
      if (done) return
      if (e.code === 'Escape') return void finish()
      const r = acceleratorFromKey({
        code: e.code,
        ctrl: e.ctrlKey,
        alt: e.altKey,
        shift: e.shiftKey,
        meta: e.metaKey
      })
      if ('pending' in r) return
      if ('error' in r) return setMessage({ ok: false, text: r.error })
      if (others.includes(r.accelerator))
        return setMessage({ ok: false, text: `${r.accelerator} já é outro atalho do app. Escolha outra.` })
      void finish(r.accelerator)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
    // props.onSaved muda a cada render do pai; o efeito só depende da gravação.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recording, field, value, others.join('|')])

  return (
    <div className="space-y-1">
      <div className="flex items-center gap-2">
        <kbd
          className={`rounded border px-3 py-1.5 font-mono text-sm ${
            recording ? 'animate-pulse border-poe-gold text-poe-gold' : 'border-poe-border'
          }`}
        >
          {recording ? 'Aperte as teclas…' : value}
        </kbd>
        {recording ? (
          <button
            className="btn"
            onClick={() => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape' }))}
          >
            Cancelar
          </button>
        ) : (
          <button
            className="btn"
            onClick={async () => {
              setMessage({ ok: true, text: 'Aperte a combinação desejada (Esc cancela).' })
              await window.api.pauseHotkeys(true)
              setRecording(true)
            }}
          >
            <Keyboard size={14} /> Mudar
          </button>
        )}
      </div>
      {message && (
        <p className={message.ok ? 'text-xs text-green-400' : 'text-xs text-red-300'}>{message.text}</p>
      )}
    </div>
  )
}
