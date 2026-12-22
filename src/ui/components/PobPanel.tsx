/**
 * Path of Building na aba Builds (Fase 2b):
 *  - recalcular os stats das builds ativas com o PoB;
 *  - "testar um item no meu personagem": cola o texto do item (Ctrl+C no jogo),
 *    escolhe o slot e vê antes/depois calculado pelo próprio PoB.
 */
import { useEffect, useState } from 'react'
import { slotLabel, type BuildRole, type SavedBuildInfo } from '../../shared/build'
import type { PobStatus, PobSwapResult } from '../../shared/pob'
import { SourceTag } from './BuildStatus'
import { describePobStatus } from './PobSettings'

const SWAP_SLOTS = [
  'Weapon 1',
  'Weapon 2',
  'Helmet',
  'Body Armour',
  'Gloves',
  'Boots',
  'Amulet',
  'Ring 1',
  'Ring 2',
  'Belt'
]

const SWAP_STATS: { key: string; label: string; unit?: string }[] = [
  { key: 'CombinedDPS', label: 'DPS total' },
  { key: 'Life', label: 'Vida' },
  { key: 'EnergyShield', label: 'Escudo de energia' },
  { key: 'Mana', label: 'Mana' },
  { key: 'Spirit', label: 'Espírito' },
  { key: 'TotalEHP', label: 'Vida efetiva (EHP)' },
  { key: 'Armour', label: 'Armadura' },
  { key: 'Evasion', label: 'Evasão' },
  { key: 'FireResist', label: 'Res. fogo', unit: '%' },
  { key: 'ColdResist', label: 'Res. frio', unit: '%' },
  { key: 'LightningResist', label: 'Res. raio', unit: '%' },
  { key: 'ChaosResist', label: 'Res. caos', unit: '%' },
  { key: 'Str', label: 'Força' },
  { key: 'Dex', label: 'Destreza' },
  { key: 'Int', label: 'Inteligência' },
  { key: 'EffectiveMovementSpeedMod', label: 'Velocidade de movimento' }
]

const num = (v: number) =>
  Math.abs(v) >= 1000
    ? Math.round(v).toLocaleString('pt-BR')
    : (Math.round(v * 10) / 10).toLocaleString('pt-BR')

export function PobPanel({
  builds,
  onChange
}: {
  builds: SavedBuildInfo[]
  onChange: () => Promise<void>
}): React.JSX.Element {
  const [status, setStatus] = useState<PobStatus>()
  const [busy, setBusy] = useState<BuildRole | 'swap'>()
  const [message, setMessage] = useState<{ ok: boolean; text: string }>()
  const [slot, setSlot] = useState('Ring 1')
  const [itemText, setItemText] = useState('')
  const [swap, setSwap] = useState<PobSwapResult>()

  useEffect(() => {
    void window.api.getPobStatus().then(setStatus)
  }, [])

  const desc = describePobStatus(status)
  const usable = status?.state === 'ready' || status?.state === 'stopped' || status?.state === 'starting'
  const active = (role: BuildRole) => builds.find((b) => b.role === role && b.active)

  async function recalc(role: BuildRole) {
    setBusy(role)
    setMessage(undefined)
    try {
      const res = await window.api.recalcBuildWithPob(role)
      setMessage(
        res.error
          ? { ok: false, text: res.error }
          : { ok: true, text: 'Stats recalculados pelo Path of Building.' }
      )
      await onChange()
    } finally {
      setBusy(undefined)
      setStatus(await window.api.getPobStatus())
    }
  }

  async function runSwap() {
    setBusy('swap')
    setMessage(undefined)
    setSwap(undefined)
    try {
      const res = await window.api.pobSwapItem(slot, itemText)
      if (res.error) setMessage({ ok: false, text: res.error })
      else setSwap(res.result)
    } finally {
      setBusy(undefined)
      setStatus(await window.api.getPobStatus())
    }
  }

  return (
    <section className="space-y-3 panel">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="font-display text-lg text-poe-gold">Path of Building</h2>
        <span className={`text-xs ${desc.ok ? 'text-green-400' : 'text-amber-300'}`}>{desc.text}</span>
      </div>
      {!usable ? (
        <p className="text-sm text-poe-muted">
          Indique a pasta do Path of Building 2 nas Configurações para calcular stats e testar itens com o
          PoB.
        </p>
      ) : (
        <>
          <div className="flex flex-wrap gap-3 text-sm">
            {(['character', 'reference'] as const).map((role) => {
              const b = active(role)
              return (
                <button
                  key={role}
                  className="btn"
                  disabled={!!busy || !b?.hasPobXml}
                  title={b && !b.hasPobXml ? 'Só builds importadas por código do PoB' : undefined}
                  onClick={() => void recalc(role)}
                >
                  {busy === role
                    ? 'Calculando…'
                    : `Recalcular ${role === 'character' ? 'meu personagem' : 'a referência'}`}
                  {b?.statsRecalculatedAt && <span className="text-poe-muted"> ✓</span>}
                </button>
              )
            })}
          </div>

          <div className="space-y-2 border-t border-poe-border/50 pt-3">
            <h3 className="text-sm text-poe-gold">Testar um item no meu personagem</h3>
            <p className="text-xs text-poe-muted">
              Copie o item no jogo (Ctrl+C) ou no trade, cole aqui e escolha o slot. O PoB calcula como
              ficaria, sem mudar a sua build.
            </p>
            <div className="grid gap-2 md:grid-cols-[1fr_auto]">
              <textarea
                className="input h-24 font-mono text-xs"
                placeholder={'Item Class: Rings\nRarity: Rare\n...'}
                value={itemText}
                onChange={(e) => setItemText(e.target.value)}
              />
              <div className="flex flex-col gap-2">
                <select className="input" value={slot} onChange={(e) => setSlot(e.target.value)}>
                  {SWAP_SLOTS.map((s) => (
                    <option key={s} value={s}>
                      {slotLabel(s)}
                    </option>
                  ))}
                </select>
                <button
                  className="btn-primary"
                  disabled={!!busy || !itemText.trim() || !active('character')}
                  onClick={() => void runSwap()}
                >
                  {busy === 'swap' ? 'Calculando…' : 'Calcular'}
                </button>
              </div>
            </div>
            {swap && <SwapResult result={swap} />}
          </div>
        </>
      )}
      {message && (
        <p className={`text-sm ${message.ok ? 'text-green-400' : 'text-red-400'}`}>{message.text}</p>
      )}
    </section>
  )
}

function SwapResult({ result }: { result: PobSwapResult }) {
  const rows = SWAP_STATS.map((s) => ({
    ...s,
    before: result.before[s.key],
    after: result.after[s.key]
  })).filter((r) => r.before !== undefined && r.after !== undefined && (r.before !== 0 || r.after !== 0))
  const changed = rows.filter((r) => Math.abs(r.after! - r.before!) > 1e-6)
  return (
    <div className="space-y-2 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span>
          {result.itemName ?? 'Item'} em <b>{slotLabel(result.slot)}</b>
        </span>
        <SourceTag source="pob" />
        <span className="text-xs text-poe-muted">({result.ms} ms)</span>
      </div>
      {changed.length === 0 ? (
        <p className="text-poe-muted">Nenhum dos stats principais muda com este item.</p>
      ) : (
        <table className="text-sm">
          <tbody>
            {changed.map((r) => (
              <DiffRow key={r.key} label={r.label} unit={r.unit} before={r.before!} after={r.after!} />
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}

function DiffRow({
  label,
  unit,
  before,
  after
}: {
  label: string
  unit?: string
  before: number
  after: number
}) {
  const diff = after - before
  const pct = before !== 0 ? (diff / Math.abs(before)) * 100 : undefined
  return (
    <tr>
      <td className="pr-4">{label}</td>
      <td className="pr-2 text-poe-muted">
        {num(before)}
        {unit}
      </td>
      <td className="pr-2">→</td>
      <td className="pr-3">
        {num(after)}
        {unit}
      </td>
      <td className={diff > 0 ? 'text-green-400' : 'text-red-400'}>
        {diff > 0 ? '+' : ''}
        {num(diff)}
        {unit}
        {pct !== undefined && !unit && ` (${pct > 0 ? '+' : ''}${num(pct)}%)`}
      </td>
    </tr>
  )
}
