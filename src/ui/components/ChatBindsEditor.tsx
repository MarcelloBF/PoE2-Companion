/**
 * Configurações → Comandos de chat: uma tecla digita UM comando no chat do jogo.
 * Só funciona com o jogo na frente; mensagens para outros jogadores são bloqueadas.
 */
import { useEffect, useState } from 'react'
import { Keyboard, Plus, Trash2 } from 'lucide-react'
import { acceleratorFromKey } from '../../shared/hotkey'
import { checkChatCommand, MAX_CHAT_BINDS, SUGGESTED_COMMANDS, type ChatBind } from '../../shared/chatBinds'
import type { Settings } from '../../shared/settings'

interface Row extends ChatBind {
  key: number
}

let nextKey = 1
const toRows = (binds: ChatBind[]): Row[] => binds.map((b) => ({ ...b, key: nextKey++ }))

export function ChatBindsEditor(props: { settings: Settings; onSaved: (s: Settings) => void }) {
  const { settings } = props
  const [rows, setRows] = useState<Row[]>(() => toRows(settings.chatBinds))
  const [recording, setRecording] = useState<number>()
  const [errors, setErrors] = useState<Record<number, string>>({})

  const mainHotkeys = [settings.priceCheckHotkey, settings.lootHotkey, settings.panelHotkey]

  async function save(next: Row[]) {
    setRows(next)
    const valid = next
      .filter((r) => r.hotkey && checkChatCommand(r.command).ok)
      .map(({ hotkey, command, enabled }) => ({ hotkey, command: command.trim(), enabled }))
    const result = await window.api.saveSettings({ chatBinds: valid })
    props.onSaved(result.settings)
    const errs: Record<number, string> = {}
    for (const r of next) {
      const check = checkChatCommand(r.command)
      if (!check.ok) errs[r.key] = check.reason
      else if (!r.hotkey) errs[r.key] = 'Clique em "Tecla" e aperte o atalho.'
      else if (result.chatBindErrors?.[r.hotkey]) errs[r.key] = result.chatBindErrors[r.hotkey]!
    }
    setErrors(errs)
  }

  const update = (key: number, patch: Partial<ChatBind>) =>
    rows.map((r) => (r.key === key ? { ...r, ...patch } : r))

  useEffect(() => {
    if (recording === undefined) return
    let done = false
    const finish = async (accelerator?: string) => {
      done = true
      setRecording(undefined)
      await window.api.pauseHotkeys(false)
      if (accelerator) await save(update(recording, { hotkey: accelerator }))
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
      if ('error' in r) return setErrors((x) => ({ ...x, [recording]: r.error }))
      if (
        mainHotkeys.includes(r.accelerator) ||
        rows.some((o) => o.key !== recording && o.hotkey === r.accelerator)
      )
        return setErrors((x) => ({ ...x, [recording]: `${r.accelerator} já é usado. Escolha outra.` }))
      void finish(r.accelerator)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recording])

  const unused = SUGGESTED_COMMANDS.find((s) => !rows.some((r) => r.command === s.command))

  return (
    <div className="space-y-2">
      {rows.length === 0 && (
        <p className="text-xs text-poe-muted">Nenhum comando ainda. Ex.: F5 para /hideout.</p>
      )}
      {rows.map((r) => (
        <div key={r.key} className="space-y-1">
          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={r.enabled}
              title="Ligado"
              onChange={(e) => void save(update(r.key, { enabled: e.target.checked }))}
            />
            <button
              className={`btn min-w-24 justify-center font-mono ${recording === r.key ? 'animate-pulse text-poe-gold' : ''}`}
              onClick={async () => {
                await window.api.pauseHotkeys(true)
                setErrors((x) => ({ ...x, [r.key]: 'Aperte a tecla (Esc cancela).' }))
                setRecording(r.key)
              }}
            >
              <Keyboard size={13} /> {recording === r.key ? '…' : r.hotkey || 'Tecla'}
            </button>
            <input
              className="input flex-1 font-mono"
              list="chat-command-suggestions"
              value={r.command}
              placeholder="/hideout"
              onChange={(e) => setRows(update(r.key, { command: e.target.value }))}
              onBlur={() => void save(rows)}
            />
            <button
              className="btn px-2"
              title="Remover"
              onClick={() => void save(rows.filter((o) => o.key !== r.key))}
            >
              <Trash2 size={14} />
            </button>
          </div>
          {errors[r.key] && <p className="pl-6 text-xs text-red-300">{errors[r.key]}</p>}
        </div>
      ))}
      <datalist id="chat-command-suggestions">
        {SUGGESTED_COMMANDS.map((s) => (
          <option key={s.command} value={s.command}>
            {s.label}
          </option>
        ))}
      </datalist>
      {rows.length < MAX_CHAT_BINDS && (
        <button
          className="btn"
          onClick={() => {
            const row: Row = { key: nextKey++, hotkey: '', command: unused?.command ?? '/', enabled: true }
            setRows([...rows, row])
            setErrors((x) => ({ ...x, [row.key]: 'Clique em "Tecla" e aperte o atalho.' }))
          }}
        >
          <Plus size={14} /> Adicionar comando
        </button>
      )}
    </div>
  )
}
