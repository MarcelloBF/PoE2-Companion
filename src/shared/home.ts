/** Dicas da tela Início: o que falta configurar ou conferir, na ordem em que importa. */

/** Para onde a dica leva (mesmo formato da navegação da tela). */
export type HomeTarget = { tab: 'farm' } | { tab: 'character'; sub: 'builds' } | { tab: 'settings' }

export interface HomeTip {
  id: string
  text: string
  action: string
  target: HomeTarget
}

export interface HomeTipsInput {
  hasCharacter: boolean
  hasReference: boolean
  contact: string
  farmSession?: { status: 'running' | 'paused'; startedAt: number; strategyName: string }
  now: number
}

/** Sessão aberta há mais que isso provavelmente foi esquecida. */
const STALE_HOURS = 8

export function homeTips(input: HomeTipsInput): HomeTip[] {
  const tips: HomeTip[] = []
  const s = input.farmSession
  if (s) {
    const hours = Math.floor((input.now - s.startedAt) / 3_600_000)
    if (hours >= STALE_HOURS)
      tips.push({
        id: 'farm-stale',
        text: `A sessão de farm "${s.strategyName}" está aberta há ${hours} horas. Se você já parou, finalize para o lucro por hora ficar certo.`,
        action: 'Ver sessão',
        target: { tab: 'farm' }
      })
  }
  if (!input.hasCharacter)
    tips.push({
      id: 'character',
      text: 'Importe o seu personagem (código do Path of Building) para o app saber o que você usa.',
      action: 'Importar personagem',
      target: { tab: 'character', sub: 'builds' }
    })
  if (!input.hasReference)
    tips.push({
      id: 'reference',
      text: 'Opcional: importe uma build de referência (a que você quer alcançar) para ver o que falta e o que craftar.',
      action: 'Importar referência',
      target: { tab: 'character', sub: 'builds' }
    })
  if (!input.contact.trim())
    tips.push({
      id: 'contact',
      text: 'Preencha um contato (e-mail ou usuário do fórum). A GGG pede que apps se identifiquem.',
      action: 'Abrir configurações',
      target: { tab: 'settings' }
    })
  return tips
}
