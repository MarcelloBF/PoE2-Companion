/**
 * Modo simples do Crafting: um botão, uma resposta. Simula todos os caminhos e mostra
 * o mais barato por item pronto, com o passo a passo. O resto fica no modo detalhado.
 */
import { useState } from 'react'
import { ListChecks, Sparkles } from 'lucide-react'
import { pickBestPath, type BestPathResult } from '../../../shared/craftBest'
import type { CraftingInfo, CraftItem, CraftTarget } from '../../../shared/crafting'
import { chance, EstimateBadge, exCost, num } from './craftUi'

const RUNS = 10000

export function CraftSimple(props: {
  info: CraftingInfo
  item: CraftItem
  targets: CraftTarget[]
  onDetails: () => void
}): React.JSX.Element {
  const { item, targets } = props
  const key = JSON.stringify([item, targets])
  // O resultado guarda a chave do item + objetivo que o gerou: mudou o objetivo, some sozinho.
  const [state, setState] = useState<{
    key: string
    loading?: boolean
    result?: BestPathResult
    perDivine?: number
    error?: string
  }>()
  const current = state?.key === key ? state : undefined

  const run = async () => {
    setState({ key, loading: true })
    const paths = await window.api.craftingPaths(item, targets)
    let perDivine: number | undefined
    const done = await Promise.all(
      paths.map(async (path) => {
        const r = await window.api.craftingSimulate(item, targets, path.id, RUNS)
        if (r.exaltedPerDivine) perDivine = r.exaltedPerDivine
        return r.result ? { path, result: r.result } : undefined
      })
    )
    const ok = done.filter((d): d is NonNullable<typeof d> => d !== undefined)
    if (!ok.length) return setState({ key, error: 'Não deu para simular nenhum caminho para esse item.' })
    const result = pickBestPath(ok)
    setState({ key, result, ...(perDivine ? { perDivine } : {}) })
    // Guarda o plano para o painel no jogo (atalho do painel → aba Craft).
    if (result.best)
      void window.api.setCraftPlan({
        itemLabel: `${item.base} (nível ${item.itemLevel})`,
        targets: targets.map(
          (t) => `${familyLabel(t.family)} · tier ${t.maxTier} ou melhor${t.required ? '' : ' (opcional)'}`
        ),
        pathTitle: result.best.path.title,
        checklist: result.best.path.checklist,
        costText: exCost(result.best.costPerSuccess, perDivine),
        chanceText: chance(result.best.result.successRate),
        savedAt: Date.now()
      })
  }

  if (!targets.length)
    return (
      <section className="panel text-sm text-poe-muted">
        Escolha acima os mods que você quer no item (o objetivo). Depois é só clicar em “Calcular”.
      </section>
    )

  const best = current?.result?.best
  return (
    <section className="panel space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-display text-lg text-poe-gold">Melhor jeito de craftar</h2>
        <EstimateBadge info={props.info} />
        <span className="flex-1" />
        <button className="btn-primary" disabled={current?.loading} onClick={() => void run()}>
          <Sparkles size={14} />{' '}
          {current?.loading ? 'Calculando…' : current ? 'Calcular de novo' : 'Calcular'}
        </button>
      </div>

      {!current && (
        <p className="text-sm text-poe-muted">
          O app testa cada jeito de craftar {RUNS.toLocaleString('pt-BR')} vezes e mostra o que sai mais
          barato, com os preços atuais.
        </p>
      )}
      {current?.error && <p className="text-sm text-poe-bad">{current.error}</p>}
      {current?.result?.reason && <p className="text-sm text-poe-bad">{current.result.reason}</p>}

      {best && (
        <div className="space-y-3 text-sm">
          <div className="text-base font-medium text-poe-gold-bright">{best.path.title}</div>
          <div className="grid grid-cols-3 gap-2">
            <Big label="Custo esperado" value={exCost(best.costPerSuccess, current?.perDivine)} />
            <Big
              label="Chance de dar certo"
              value={chance(best.result.successRate)}
              hint={best.path.fromScratch ? 'trocando de base quando estraga' : 'continuando este item'}
            />
            {best.result.successRate >= 0.9 ? (
              <Big
                label="Se der azar"
                value={exCost(best.result.p90Cost, current?.perDivine)}
                hint="9 em cada 10 gastam menos que isso"
              />
            ) : (
              <Big
                label="Por tentativa"
                value={exCost(best.result.meanCost, current?.perDivine)}
                hint="quanto se gasta, em média, em cada tentativa"
              />
            )}
          </div>
          <div>
            <div className="mb-1 flex items-center gap-1 text-xs uppercase text-poe-muted">
              <ListChecks size={14} /> Passo a passo (você faz no jogo)
            </div>
            <ol className="list-decimal space-y-0.5 pl-5">
              {best.path.checklist.map((c, i) => (
                <li key={i}>{c}</li>
              ))}
            </ol>
          </div>
          {best.missingPrices.length > 0 && (
            <p className="text-xs text-amber-300">
              Sem preço no poe.ninja para: {best.missingPrices.join(', ')}. O custo real pode ser maior.
            </p>
          )}
          <p className="text-xs text-poe-muted">
            {current?.result?.others.length
              ? `Outros ${current.result.others.length} jeito(s) saem mais caros (o seguinte custa ${exCost(
                  current.result.others[0]!.costPerSuccess,
                  current.perDivine
                )}, ${num(current.result.others[0]!.costPerSuccess / best.costPerSuccess, 1)}× mais). `
              : ''}
            É uma estimativa: as chances usam pesos aproximados.{' '}
            <button className="underline hover:text-poe-gold" onClick={props.onDetails}>
              Ver todos os caminhos e detalhes
            </button>
          </p>
        </div>
      )}
    </section>
  )
}

/** "IncreasedLife" -> "Increased Life" (o id da família é em inglês). */
function familyLabel(family: string): string {
  return family.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' ')
}

function Big({ label, value, hint }: { label: string; value: string; hint?: string }): React.JSX.Element {
  return (
    <div className="rounded-lg border border-poe-border/70 bg-black/25 px-3 py-2">
      <div className="text-[11px] uppercase text-poe-muted">{label}</div>
      <div className="font-display text-lg text-poe-value">{value}</div>
      {hint && <div className="text-[11px] text-poe-muted">{hint}</div>}
    </div>
  )
}
