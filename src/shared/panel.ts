/** Último plano de craft calculado no modo simples (o painel no jogo mostra o passo a passo). */
export interface CraftPlanSummary {
  /** Base e objetivo, em texto curto ("Ruby Ring: vida + res. fogo"). */
  itemLabel: string
  targets: string[]
  pathTitle: string
  checklist: string[]
  costText: string
  chanceText: string
  savedAt: number
}
