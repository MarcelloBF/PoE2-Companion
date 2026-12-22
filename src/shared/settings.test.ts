import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS, normalizeSettings } from './settings'

describe('normalizeSettings', () => {
  it('usa os padrões quando o arquivo não existe ou está corrompido', () => {
    expect(normalizeSettings(undefined)).toEqual(DEFAULT_SETTINGS)
    expect(normalizeSettings('lixo')).toEqual(DEFAULT_SETTINGS)
  })

  it('nunca deixa o cache do poe.ninja abaixo de 15 minutos', () => {
    expect(normalizeSettings({ ninjaCacheMinutes: 1 }).ninjaCacheMinutes).toBe(15)
  })

  it('limita a porcentagem mínima dos mods entre 50 e 100', () => {
    expect(normalizeSettings({ minValuePercent: 10 }).minValuePercent).toBe(50)
    expect(normalizeSettings({ minValuePercent: 300 }).minValuePercent).toBe(100)
  })

  it('ignora valores inválidos e mantém os válidos', () => {
    const s = normalizeSettings({ tradeStatus: 'xyz', copyMode: 'simple', league: ' Standard ' })
    expect(s.tradeStatus).toBe('available')
    expect(s.copyMode).toBe('simple')
    expect(s.league).toBe('Standard')
  })
})

describe('atalho do painel', () => {
  it('tem padrão Ctrl+Shift+B e guarda o escolhido', () => {
    expect(normalizeSettings(undefined).panelHotkey).toBe('Ctrl+Shift+B')
    expect(normalizeSettings({ panelHotkey: ' Alt+P ' }).panelHotkey).toBe('Alt+P')
    expect(normalizeSettings({ panelHotkey: '' }).panelHotkey).toBe('Ctrl+Shift+B')
  })
})

describe('primeiro uso', () => {
  it('começa sem o passo a passo concluído e guarda quando conclui', () => {
    expect(normalizeSettings(undefined).onboarded).toBe(false)
    expect(normalizeSettings({ onboarded: 'sim' }).onboarded).toBe(false)
    expect(normalizeSettings({ onboarded: true }).onboarded).toBe(true)
  })
})
