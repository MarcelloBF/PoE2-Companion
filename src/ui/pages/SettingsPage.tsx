/**
 * Configurações. "Básico" tem o que quase todo mundo mexe; "Avançado" fica fechado.
 * Tudo salva sozinho: não existe botão "Salvar".
 */
import { useEffect, useRef, useState } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import type { AppInfo, LeagueOption } from '../../shared/ipc'
import type { Settings, TradeStatus } from '../../shared/settings'
import { HotkeyRecorder } from '../components/HotkeyRecorder'
import { hotkeyWarning } from '../../shared/hotkey'
import { ChatBindsEditor } from '../components/ChatBindsEditor'
import { PobSettings } from '../components/PobSettings'

const STATUS_LABEL: Record<TradeStatus, string> = {
  available: 'Compra instantânea + vendedores online (recomendado)',
  securable: 'Só compra instantânea',
  online: 'Só vendedores online',
  onlineleague: 'Só vendedores online na liga',
  any: 'Todos, inclusive offline'
}

/** Campos de texto e controles deslizantes esperam a pessoa parar de mexer antes de salvar. */
const TYPING_DELAY_MS = 600

export function SettingsPage({
  settings,
  onSaved
}: {
  settings: Settings
  onSaved: (s: Settings) => void
}): React.JSX.Element {
  const [draft, setDraft] = useState(settings)
  const [leagues, setLeagues] = useState<LeagueOption[]>([])
  const [leagueError, setLeagueError] = useState<string>()
  const [info, setInfo] = useState<AppInfo>()
  const [savedAt, setSavedAt] = useState<number>()
  const timers = useRef(new Map<keyof Settings, ReturnType<typeof setTimeout>>())

  useEffect(() => {
    window.api
      .getLeagues()
      .then(setLeagues)
      .catch(() => setLeagueError('Não foi possível carregar as ligas do poe.ninja.'))
    void window.api.getAppInfo().then(setInfo)
    const pending = timers.current
    return () => pending.forEach((t) => clearTimeout(t))
  }, [])

  async function persist(patch: Partial<Settings>) {
    const result = await window.api.saveSettings(patch)
    // O que ainda espera a pausa na digitação continua como está na tela.
    setDraft((d) => ({ ...d, ...result.settings, ...pendingValues(d, timers.current) }))
    onSaved(result.settings)
    setSavedAt(Date.now())
  }

  /** Muda um campo na tela e salva (na hora, ou depois de uma pausa na digitação). */
  function set<K extends keyof Settings>(key: K, value: Settings[K], delayed = false) {
    setDraft((d) => ({ ...d, [key]: value }))
    const old = timers.current.get(key)
    if (old) clearTimeout(old)
    if (!delayed) {
      void persist({ [key]: value } as Partial<Settings>)
      return
    }
    timers.current.set(
      key,
      setTimeout(() => {
        timers.current.delete(key)
        void persist({ [key]: value } as Partial<Settings>)
      }, TYPING_DELAY_MS)
    )
  }

  const hotkeySaved = (s: Settings) => {
    setDraft((d) => ({
      ...d,
      priceCheckHotkey: s.priceCheckHotkey,
      lootHotkey: s.lootHotkey,
      panelHotkey: s.panelHotkey
    }))
    onSaved(s)
    setSavedAt(Date.now())
  }

  return (
    <div className="max-w-xl space-y-6">
      <SavedBadge at={savedAt} />

      <section className="space-y-5">
        <Field label="Liga" hint="Os preços vêm dessa liga. “Automática” usa a liga temporária atual.">
          <select className="input" value={draft.league} onChange={(e) => set('league', e.target.value)}>
            <option value="">Automática{leagues[0] ? ` (${leagues[0].name})` : ''}</option>
            {leagues.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
          {leagueError && <p className="text-xs text-red-300">{leagueError}</p>}
        </Field>

        <Field
          label="Atalho para ver o preço"
          hint="No jogo, deixe o mouse sobre o item e aperte este atalho."
        >
          <HotkeyRecorder field="priceCheckHotkey" settings={draft} onSaved={hotkeySaved} />
          {hotkeyWarning(draft.priceCheckHotkey) && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-700/50 bg-amber-950/30 p-2 text-xs text-amber-200">
              <span className="flex-1">{hotkeyWarning(draft.priceCheckHotkey)}</span>
              {![draft.lootHotkey, draft.panelHotkey].includes('Ctrl+D') && (
                <button
                  className="btn"
                  onClick={async () => {
                    const r = await window.api.saveSettings({ priceCheckHotkey: 'Ctrl+D' })
                    if (!r.hotkeyError) hotkeySaved(r.settings)
                  }}
                >
                  Usar Ctrl+D
                </button>
              )}
            </div>
          )}
        </Field>

        <Field
          label="Atalho para somar ao loot do farm"
          hint="Com uma sessão de farm aberta: mostra o preço do item e soma o valor ao seu loot."
        >
          <HotkeyRecorder field="lootHotkey" settings={draft} onSaved={hotkeySaved} />
        </Field>

        <Field
          label="Atalho do painel no jogo"
          hint="Abre e fecha um painel por cima do jogo com o que falta na build, o passo a passo do craft e a árvore. Não aperta nada no jogo. Funciona com o jogo em Janela ou Janela sem bordas."
        >
          <HotkeyRecorder field="panelHotkey" settings={draft} onSaved={hotkeySaved} />
        </Field>

        <Field
          label="Comandos de chat"
          hint="Uma tecla digita um comando no chat do jogo e aperta Enter (ex.: F5 → /hideout). Só funciona com o jogo na frente. Mensagens para outros jogadores (whisper, trade, convite) não são permitidas."
        >
          <ChatBindsEditor
            settings={draft}
            onSaved={(s) => {
              onSaved(s)
              setSavedAt(Date.now())
            }}
          />
        </Field>

        <Field
          label="Seu contato"
          hint="E-mail ou usuário do fórum. A GGG pede que apps se identifiquem; ele só vai junto das consultas ao trade e ao poe.ninja."
        >
          <input
            className="input"
            value={draft.contact}
            placeholder="ex.: seu-email@exemplo.com"
            onChange={(e) => set('contact', e.target.value, true)}
          />
        </Field>
      </section>

      <details className="group rounded-lg border border-poe-border">
        <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-sm text-poe-gold">
          Avançado
          <ChevronDown size={16} className="transition-transform group-open:rotate-180" />
        </summary>
        <div className="space-y-5 border-t border-poe-border px-4 py-4">
          <Field
            label="Como copiar o item"
            hint="A cópia detalhada traz o tier e as faixas de cada mod, e deixa o preço mais preciso. Nos dois casos o app aperta só uma combinação no jogo."
          >
            <select
              className="input"
              value={draft.copyMode}
              onChange={(e) => set('copyMode', e.target.value as Settings['copyMode'])}
            >
              <option value="advanced">Detalhada (Ctrl+Alt+C), recomendado</option>
              <option value="simple">Simples (Ctrl+C)</option>
            </select>
          </Field>

          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={draft.restoreClipboard}
              onChange={(e) => set('restoreClipboard', e.target.checked)}
            />
            Depois de copiar o item, devolver o que estava na área de transferência
          </label>

          <Field label="Quais vendedores considerar no trade">
            <select
              className="input"
              value={draft.tradeStatus}
              onChange={(e) => set('tradeStatus', e.target.value as TradeStatus)}
            >
              {(Object.keys(STATUS_LABEL) as TradeStatus[]).map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABEL[s]}
                </option>
              ))}
            </select>
          </Field>

          <Field
            label={`Busca “Mais exato”: pelo menos ${draft.minValuePercent}% dos valores`}
            hint="Vale para o botão “Mais exato” dos itens raros. A busca normal usa 80% e a “Mais aberto”, 60% (ou este valor, se for menor)."
          >
            <input
              type="range"
              min={50}
              max={100}
              step={5}
              value={draft.minValuePercent}
              onChange={(e) => set('minValuePercent', Number(e.target.value), true)}
              className="w-full accent-poe-gold"
            />
          </Field>

          <Field
            label={`Atualizar preços do poe.ninja a cada ${draft.ninjaCacheMinutes} minutos`}
            hint="O poe.ninja atualiza mais ou menos de hora em hora. Mínimo 15 minutos, para não sobrecarregar o site."
          >
            <input
              type="range"
              min={15}
              max={120}
              step={5}
              value={draft.ninjaCacheMinutes}
              onChange={(e) => set('ninjaCacheMinutes', Number(e.target.value), true)}
              className="w-full accent-poe-gold"
            />
          </Field>

          <Field
            label={`“O que melhorar” e wishlist: até ${draft.upgradeMaxSearches} buscas no trade por clique`}
            hint="Mais buscas acham mais opções, mas o trade limita quantas buscas por minuto cada pessoa pode fazer."
          >
            <input
              type="range"
              min={1}
              max={6}
              step={1}
              value={draft.upgradeMaxSearches}
              onChange={(e) => set('upgradeMaxSearches', Number(e.target.value), true)}
              className="w-full accent-poe-gold"
            />
          </Field>

          <Field
            label={`“O que melhorar”: o item novo precisa ter ${draft.upgradeKeepPercent}% dos mods importantes do atual`}
            hint="Evita trocar um item bom por outro que ganha numa coisa e perde em outra."
          >
            <input
              type="range"
              min={50}
              max={100}
              step={5}
              value={draft.upgradeKeepPercent}
              onChange={(e) => set('upgradeKeepPercent', Number(e.target.value), true)}
              className="w-full accent-poe-gold"
            />
          </Field>

          <Field
            label="Path of Building 2 (opcional)"
            hint="Se você tem o PoB2 instalado, o app usa ele (sem abrir janela) para calcular dano e defesa com precisão. Vazio = procurar sozinho."
          >
            <PobSettings folder={draft.pobFolder} onFolderChange={(f) => set('pobFolder', f)} />
          </Field>

          {info && (
            <p className="border-t border-poe-border pt-3 text-xs text-poe-muted">
              v{info.version} · Electron {info.electron} · Dicionário: {info.dictionarySize} mods · Dados em{' '}
              {info.dataPath}
            </p>
          )}
        </div>
      </details>
    </div>
  )
}

function pendingValues(d: Settings, pending: Map<keyof Settings, unknown>): Partial<Settings> {
  const out: Record<string, unknown> = {}
  for (const k of pending.keys()) out[k] = d[k]
  return out as Partial<Settings>
}

function SavedBadge({ at }: { at?: number }): React.JSX.Element {
  return (
    <p className="flex h-5 items-center gap-1 text-xs text-poe-muted">
      {at ? (
        <>
          <Check size={14} className="text-green-400" /> Salvo automaticamente às{' '}
          {new Date(at).toLocaleTimeString('pt-BR')}
        </>
      ) : (
        'As mudanças são salvas sozinhas.'
      )}
    </p>
  )
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <div className="text-sm text-poe-gold">{label}</div>
      {children}
      {hint && <p className="text-xs text-poe-muted">{hint}</p>}
    </div>
  )
}
