/**
 * Painel de status (stats do PoB, meu personagem x referência) e lista "o que falta".
 * Cada número mostra a origem: "Calculado pelo Path of Building" ou "estimativa aproximada".
 */
import { useState } from 'react'
import { Translator } from '../../i18n/translator'
import type { BuildComparison, ComparedStat, Gap, MissingMod, SlotCostResult } from '../../shared/build'
import { formatCurrency } from '../../shared/format'

const translator = new Translator()
const fmt = (n: number | undefined, unit?: string) =>
  n === undefined
    ? '—'
    : `${n >= 10000 ? Math.round(n).toLocaleString('pt-BR') : Math.round(n * 10) / 10}${unit ?? ''}`

const STATUS_COLOR: Record<ComparedStat['status'], string> = {
  ok: 'text-green-400',
  close: 'text-amber-300',
  low: 'text-red-400',
  unknown: 'text-poe-muted'
}

export function SourceTag({ source }: { source: 'pob' | 'estimate' }): React.JSX.Element {
  return source === 'pob' ? (
    <span className="rounded bg-sky-900/40 px-1.5 text-[10px] text-sky-300">
      Calculado pelo Path of Building
    </span>
  ) : (
    <span className="rounded bg-amber-900/40 px-1.5 text-[10px] text-amber-300">estimativa aproximada</span>
  )
}

export function BuildStatus({ comparison }: { comparison: BuildComparison }): React.JSX.Element {
  const { reference, character, stats, gaps } = comparison
  if (!reference && !character) {
    return (
      <section className="panel text-sm text-poe-muted">
        Importe uma build de referência e o seu personagem para ver o painel de status.
      </section>
    )
  }
  const groups = ['defesa', 'resistência', 'atributo', 'ataque'] as const
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section className="panel">
        <div className="mb-3 flex items-center gap-2">
          <h2 className="font-display text-lg text-poe-gold">Painel de status</h2>
          <SourceTag source="pob" />
        </div>
        {stats.length === 0 ? (
          <p className="text-sm text-poe-muted">
            As builds ativas não têm stats calculados (arquivos do Build Planner não trazem). Use o código do
            PoB.
          </p>
        ) : (
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-poe-muted">
              <tr>
                <th className="py-1 font-normal">Stat</th>
                <th className="font-normal">Meu personagem</th>
                <th className="font-normal">Meta</th>
              </tr>
            </thead>
            {groups.map((g) => {
              const rows = stats.filter((s) => s.group === g)
              if (!rows.length) return null
              return (
                <tbody key={g} className="border-t border-poe-border/50">
                  {rows.map((s) => (
                    <tr key={s.key}>
                      <td className="py-0.5">{s.label}</td>
                      <td className={STATUS_COLOR[s.status]}>{fmt(s.character, s.unit)}</td>
                      <td className="text-poe-muted">
                        {fmt(s.target, s.unit)}
                        {s.key.endsWith('Resist') && s.key !== 'ChaosResist' ? ' (cap)' : ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
              )
            })}
          </table>
        )}
        <p className="mt-3 text-xs text-poe-muted">
          {character ? `Personagem: ${character.name}` : 'Personagem não importado'} ·{' '}
          {reference ? `Referência: ${reference.name}` : 'Referência não importada'}
        </p>
      </section>

      <section className="panel">
        <h2 className="mb-3 font-display text-lg text-poe-gold">O que falta</h2>
        {gaps.length === 0 ? (
          <p className="text-sm text-green-400">Nada importante faltando em relação à referência. 🎉</p>
        ) : (
          <ul className="space-y-3">
            {gaps.map((g, i) => (
              <GapRow key={`${g.title}-${i}`} gap={g} />
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

const SEVERITY_DOT: Record<Gap['severity'], string> = {
  high: 'bg-red-500',
  medium: 'bg-amber-400',
  low: 'bg-stone-500'
}

export function GapRow({ gap }: { gap: Gap }) {
  const [cost, setCost] = useState<SlotCostResult | 'loading'>()
  return (
    <li className="text-sm">
      <div className="flex items-start gap-2">
        <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${SEVERITY_DOT[gap.severity]}`} />
        <div className="flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span>{gap.title}</span>
            <SourceTag source={gap.source} />
          </div>
          {gap.detail && <p className="text-xs text-poe-muted">{gap.detail}</p>}
          {gap.missingMods && <MissingModList mods={gap.missingMods} />}
          {gap.slot && (
            <div className="text-xs">
              {cost === undefined && (
                <button
                  className="text-poe-gold hover:underline"
                  title="Faz 1 busca no site de trade (únicos usam o poe.ninja)"
                  onClick={() => {
                    setCost('loading')
                    void window.api.estimateSlotCost(gap.slot!).then(setCost)
                  }}
                >
                  Quanto custa um item como o da referência?
                </button>
              )}
              {cost === 'loading' && <span className="text-poe-muted">Consultando preço…</span>}
              {cost && cost !== 'loading' && <CostView cost={cost} />}
            </div>
          )}
        </div>
      </div>
    </li>
  )
}

function MissingModList({ mods }: { mods: MissingMod[] }) {
  return (
    <ul className="space-y-0.5 text-xs text-poe-muted">
      {mods.map((m) => {
        const ref = translator.translateMod({
          text: m.text,
          template: m.template,
          values: [m.referenceValue]
        })
        return (
          <li key={m.template}>
            • {ref.text}
            <span className="text-poe-muted/70">
              {' '}
              — você tem {m.characterValue !== undefined ? fmt(m.characterValue) : 'nada'}
            </span>
          </li>
        )
      })}
    </ul>
  )
}

function CostView({ cost }: { cost: SlotCostResult }) {
  if (cost.error) return <span className="text-red-400">{cost.error}</span>
  const p = cost.price
  if (!p) return null
  const ex = p.medianExalted ?? p.unitExalted
  const div = p.medianDivine ?? p.unitDivine
  return (
    <div className="space-y-0.5">
      {ex !== undefined || div !== undefined ? (
        <span>
          Custo aproximado: <span className="text-poe-gold">{formatCurrency(ex ?? NaN, 'exalted')}</span>
          <span className="text-poe-muted"> · {formatCurrency(div ?? NaN, 'divine')}</span>
          {p.totalListings !== undefined && (
            <span className="text-poe-muted"> ({p.totalListings} anúncios)</span>
          )}
        </span>
      ) : (
        <span className="text-poe-muted">
          Nenhum anúncio encontrado. Se quiser uma busca mais ampla, diminua o &quot;valor mínimo dos
          mods&quot; nas Configurações.
        </span>
      )}
      {p.tradeUrl && (
        <button
          className="ml-2 text-poe-gold hover:underline"
          onClick={() => void window.api.openExternal(p.tradeUrl!)}
        >
          abrir no trade
        </button>
      )}
      {p.notes
        .filter((n) => !n.startsWith('Nenhum anúncio'))
        .map((n) => (
          <p key={n} className="text-poe-muted">
            {n}
          </p>
        ))}
    </div>
  )
}
