/**
 * Importar build: colar código PoB / link do pobb.in, escolher um arquivo,
 * ou pegar um .build da pasta do Build Planner do jogo.
 */
import { useEffect, useState } from 'react'
import type { BuildRole, ImportInput } from '../../shared/build'

export function BuildImport({
  onImport
}: {
  onImport: (input: ImportInput, role: BuildRole) => Promise<string | undefined>
}): React.JSX.Element {
  const [role, setRole] = useState<BuildRole>('reference')
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ ok: boolean; text: string }>()
  const [planner, setPlanner] = useState<{ folder: string; files: string[] }>()

  useEffect(() => {
    void window.api.listBuildPlannerFiles().then(setPlanner)
  }, [])

  async function run(input: ImportInput) {
    setBusy(true)
    setMessage(undefined)
    try {
      const error = await onImport(input, role)
      setMessage(error ? { ok: false, text: error } : { ok: true, text: 'Build importada.' })
      if (!error && input.kind === 'text') setText('')
    } finally {
      setBusy(false)
    }
  }

  async function onFile(file: File | undefined) {
    if (!file) return
    await run({ kind: 'file', fileName: file.name, content: await file.text() })
  }

  return (
    <section className="space-y-3 panel">
      <h2 className="font-display text-lg text-poe-gold">Importar build</h2>
      <div className="flex gap-4 text-sm">
        {(
          [
            ['reference', 'Build de referência (a que quero seguir)'],
            ['character', 'Meu personagem']
          ] as const
        ).map(([value, label]) => (
          <label key={value} className="flex items-center gap-1.5">
            <input type="radio" checked={role === value} onChange={() => setRole(value)} />
            {label}
          </label>
        ))}
      </div>
      <textarea
        className="input h-28 font-mono text-xs"
        placeholder="Cole o código do Path of Building ou um link do pobb.in"
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <div className="flex flex-wrap items-center gap-3">
        <button
          className="btn-primary"
          disabled={busy || !text.trim()}
          onClick={() => void run({ kind: 'text', text })}
        >
          {busy ? 'Importando…' : 'Importar'}
        </button>
        <label className="cursor-pointer text-sm text-poe-muted hover:text-poe-text">
          ou escolher arquivo (.build, .txt, .xml)
          <input
            type="file"
            accept=".build,.txt,.xml"
            className="hidden"
            onChange={(e) => {
              void onFile(e.target.files?.[0])
              e.target.value = ''
            }}
          />
        </label>
      </div>
      {message && (
        <p className={`text-sm ${message.ok ? 'text-green-400' : 'text-red-400'}`}>{message.text}</p>
      )}

      <details className="text-sm text-poe-muted">
        <summary className="cursor-pointer">Como pegar o código de cada site</summary>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li>
            <b>Meu personagem:</b> no Path of Building 2, use Import/Export → importar o personagem da sua
            conta, depois &quot;Generate&quot; e copie o código.
          </li>
          <li>
            <b>poe.ninja:</b> na página do personagem, use o botão de copiar o código do Path of Building.
          </li>
          <li>
            <b>Mobalytics / Maxroll:</b> no guia, procure a exportação para Path of Building e copie o código.
          </li>
          <li>
            <b>pobb.in:</b> cole o link direto.
          </li>
        </ul>
      </details>

      {planner && (
        <div className="text-sm">
          <p className="text-poe-muted">
            Build Planner do jogo: <span className="font-mono text-xs">{planner.folder}</span>
          </p>
          {planner.files.length === 0 ? (
            <p className="text-xs text-poe-muted">Nenhum arquivo .build nessa pasta.</p>
          ) : (
            <ul className="mt-1 space-y-1">
              {planner.files.map((f) => (
                <li key={f} className="flex items-center gap-2">
                  <span className="font-mono text-xs">{f}</span>
                  <button
                    className="text-xs text-poe-gold hover:underline disabled:opacity-50"
                    disabled={busy}
                    onClick={() => void run({ kind: 'buildplanner', fileName: f })}
                  >
                    importar
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  )
}
