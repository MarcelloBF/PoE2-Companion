import { describe, expect, it } from 'vitest'
import { homeTips } from './home'

const base = {
  hasCharacter: true,
  hasReference: true,
  contact: 'eu@x',
  farmSession: undefined as
    undefined | { status: 'running' | 'paused'; startedAt: number; strategyName: string },
  now: Date.UTC(2026, 11, 21, 12)
}

describe('dicas da tela inicial', () => {
  it('não mostra nada quando está tudo configurado', () => {
    expect(homeTips(base)).toEqual([])
  })

  it('pede o personagem primeiro, depois a referência e o contato', () => {
    const tips = homeTips({ ...base, hasCharacter: false, hasReference: false, contact: '' })
    expect(tips.map((t) => t.id)).toEqual(['character', 'reference', 'contact'])
    expect(tips[0]).toMatchObject({ target: { tab: 'character', sub: 'builds' } })
    expect(tips[2]).toMatchObject({ target: { tab: 'settings' } })
  })

  it('avisa de uma sessão de farm esquecida aberta', () => {
    const tips = homeTips({
      ...base,
      farmSession: { status: 'running', startedAt: base.now - 19 * 3_600_000, strategyName: 'Breach' }
    })
    expect(tips).toHaveLength(1)
    expect(tips[0]).toMatchObject({ id: 'farm-stale', target: { tab: 'farm' } })
    expect(tips[0]!.text).toMatch(/19 horas/)
    // Sessão recente não é "esquecida".
    expect(
      homeTips({
        ...base,
        farmSession: { status: 'running', startedAt: base.now - 3_600_000, strategyName: 'B' }
      })
    ).toEqual([])
  })
})
