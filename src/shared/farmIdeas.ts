import type { FarmStrategy, MechanicSummary } from './farm'

/**
 * Rascunho de estratégia a partir de uma "ideia do mercado". Não inventa nada: os
 * custos são a waystone e só os itens de entrada que o usuário marcou (1 de cada, ele
 * ajusta), e os drops são os 5 itens mais valiosos da mecânica hoje no poe.ninja.
 * O rascunho abre no editor; só vira estratégia quando o usuário salva.
 */
export function strategyFromIdea(
  idea: MechanicSummary,
  chosenEntries: string[],
  ctx: { league: string; date: Date }
): FarmStrategy {
  const day = ctx.date.toLocaleDateString('pt-BR')
  return {
    id: '',
    name: `${idea.mechanic} (ideia do mercado)`,
    mechanic: idea.mechanic,
    description: '',
    costs: [{ name: 'Waystone', quantity: 1 }, ...chosenEntries.map((name) => ({ name, quantity: 1 }))],
    expectedDrops: idea.drops.slice(0, 5).map((d) => d.name),
    requirements: '',
    notes:
      `Criada a partir dos preços do poe.ninja em ${day} (liga ${ctx.league}). ` +
      'Os drops listados são os itens mais valiosos da mecânica nesse dia: não é garantia de drop. ' +
      'Ajuste as quantidades e ponha o preço da waystone.'
  }
}
