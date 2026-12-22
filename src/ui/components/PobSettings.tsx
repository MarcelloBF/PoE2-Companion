/**
 * Configuração do Path of Building 2 (Fase 2b): pasta, status e botão de teste.
 */
import { useEffect, useState } from 'react'
import type { PobStatus } from '../../shared/pob'

export function describePobStatus(s: PobStatus | undefined): { ok: boolean; text: string } {
  if (!s) return { ok: false, text: 'Verificando…' }
  switch (s.state) {
    case 'not-configured':
      return { ok: false, text: 'PoB2 não encontrado. Escolha a pasta onde ele está instalado.' }
    case 'invalid':
      return { ok: false, text: s.error }
    case 'error':
      return { ok: false, text: `Erro ao rodar o PoB ${s.version ?? ''}: ${s.error}` }
    case 'starting':
      return { ok: true, text: `Iniciando o PoB ${s.version}…` }
    case 'ready':
      return { ok: true, text: `PoB ${s.version} rodando.` }
    case 'stopped':
      return { ok: true, text: `PoB ${s.version} encontrado (inicia quando for usado).` }
  }
}

export function PobSettings({
  folder,
  onFolderChange
}: {
  folder: string
  onFolderChange: (folder: string) => void
}): React.JSX.Element {
  const [status, setStatus] = useState<PobStatus>()
  const [testing, setTesting] = useState(false)

  useEffect(() => {
    void window.api.getPobStatus().then(setStatus)
  }, [])

  const desc = describePobStatus(status)

  async function choose() {
    const picked = await window.api.choosePobFolder()
    if (picked) onFolderChange(picked)
  }

  async function test() {
    setTesting(true)
    try {
      setStatus(await window.api.testPob())
    } finally {
      setTesting(false)
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <input
          className="input"
          placeholder={
            status && 'folder' in status ? `Detectado: ${status.folder}` : 'Detectar automaticamente'
          }
          value={folder}
          onChange={(e) => onFolderChange(e.target.value)}
        />
        <button className="btn shrink-0" onClick={() => void choose()}>
          Escolher…
        </button>
      </div>
      <div className="flex items-center gap-3">
        <span className={`text-xs ${desc.ok ? 'text-green-400' : 'text-amber-300'}`}>{desc.text}</span>
        <button
          className="text-xs text-poe-gold hover:underline disabled:opacity-50"
          disabled={testing}
          title="Salve antes se mudou a pasta"
          onClick={() => void test()}
        >
          {testing ? 'Testando…' : 'Testar'}
        </button>
      </div>
    </div>
  )
}
