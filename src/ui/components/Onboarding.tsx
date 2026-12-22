/**
 * Passo a passo de primeiro uso: liga, atalho e contato. Aparece uma vez (dá para pular).
 */
import { useEffect, useState } from 'react'
import { ShieldCheck } from 'lucide-react'
import type { LeagueOption } from '../../shared/ipc'
import type { Settings } from '../../shared/settings'
import { HotkeyRecorder } from './HotkeyRecorder'

const STEPS = ['Bem-vindo', 'Liga', 'Atalho', 'Contato'] as const

export function Onboarding(props: { settings: Settings; onDone: (s: Settings) => void }): React.JSX.Element {
  const [step, setStep] = useState(0)
  const [draft, setDraft] = useState(props.settings)
  const [leagues, setLeagues] = useState<LeagueOption[]>()

  useEffect(() => {
    window.api
      .getLeagues()
      .then(setLeagues)
      .catch(() => setLeagues([]))
  }, [])

  const finish = async () => {
    const r = await window.api.saveSettings({ league: draft.league, contact: draft.contact, onboarded: true })
    props.onDone(r.settings)
  }
  const last = step === STEPS.length - 1

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="panel w-full max-w-lg space-y-5 p-6">
        <div className="flex gap-1">
          {STEPS.map((s, i) => (
            <div key={s} className={`h-1 flex-1 rounded ${i <= step ? 'bg-poe-gold' : 'bg-poe-border'}`} />
          ))}
        </div>

        {step === 0 && (
          <div className="space-y-3">
            <h2 className="font-display text-2xl text-poe-gold">Bem-vindo ao PoE2 Companion</h2>
            <p className="text-sm">
              O app mostra o preço dos itens, ajuda no farm, no crafting e a melhorar o seu personagem. São
              três perguntas rápidas para começar.
            </p>
            <p className="flex items-start gap-2 text-sm text-poe-muted">
              <ShieldCheck size={16} className="mt-0.5 shrink-0 text-poe-good" />
              Ele só lê o texto do item que o jogo copia. Nunca joga, compra, vende ou usa currency por você.
            </p>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-3">
            <h2 className="font-display text-xl text-poe-gold">Em qual liga você joga?</h2>
            <select
              className="input"
              value={draft.league}
              onChange={(e) => setDraft({ ...draft, league: e.target.value })}
            >
              <option value="">Automática{leagues?.[0] ? ` (${leagues[0].name})` : ''}</option>
              {leagues?.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
            <p className="text-xs text-poe-muted">
              “Automática” usa a liga temporária atual. Os preços vêm dessa liga.
            </p>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-3">
            <h2 className="font-display text-xl text-poe-gold">Qual tecla consulta o preço?</h2>
            <p className="text-sm">
              No jogo, deixe o mouse sobre um item e aperte esta tecla. Se quiser outra, clique em “Mudar” e
              aperte a combinação.
            </p>
            <HotkeyRecorder
              field="priceCheckHotkey"
              settings={draft}
              onSaved={(s) =>
                setDraft({ ...draft, priceCheckHotkey: s.priceCheckHotkey, lootHotkey: s.lootHotkey })
              }
            />
          </div>
        )}

        {step === 3 && (
          <div className="space-y-3">
            <h2 className="font-display text-xl text-poe-gold">Um contato (opcional)</h2>
            <p className="text-sm">
              A GGG pede que apps se identifiquem quando consultam o site de trade. Pode ser seu e-mail ou
              usuário do fórum. Ele só vai junto das consultas, em nenhum outro lugar.
            </p>
            <input
              className="input"
              placeholder="ex.: seu-email@exemplo.com"
              value={draft.contact}
              onChange={(e) => setDraft({ ...draft, contact: e.target.value })}
            />
          </div>
        )}

        <div className="flex items-center gap-2">
          <button className="text-sm text-poe-muted hover:text-poe-text" onClick={() => void finish()}>
            Pular
          </button>
          <span className="flex-1" />
          {step > 0 && (
            <button className="btn" onClick={() => setStep(step - 1)}>
              Voltar
            </button>
          )}
          <button className="btn-primary" onClick={() => (last ? void finish() : setStep(step + 1))}>
            {last ? 'Começar' : 'Continuar'}
          </button>
        </div>
      </div>
    </div>
  )
}
