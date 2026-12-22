import { describe, expect, it } from 'vitest'
import { acceleratorFromKey, copyKeyPlan, hotkeyWarning, modifiersToRelease } from './hotkey'

const err = (k: Parameters<typeof acceleratorFromKey>[0]) => {
  const r = acceleratorFromKey(k)
  return 'error' in r ? r.error : undefined
}

const key = (
  code: string,
  mods: Partial<{ ctrl: boolean; alt: boolean; shift: boolean; meta: boolean }> = {}
) => ({
  code,
  ctrl: false,
  alt: false,
  shift: false,
  meta: false,
  ...mods
})

describe('gravar atalho', () => {
  it('monta o atalho no formato do Electron', () => {
    expect(acceleratorFromKey(key('KeyD', { ctrl: true }))).toEqual({ accelerator: 'Ctrl+D' })
    expect(acceleratorFromKey(key('KeyQ', { alt: true }))).toEqual({ accelerator: 'Alt+Q' })
    expect(acceleratorFromKey(key('F1', { ctrl: true, shift: true }))).toEqual({
      accelerator: 'Ctrl+Shift+F1'
    })
    expect(acceleratorFromKey(key('Digit3', { ctrl: true }))).toEqual({ accelerator: 'Ctrl+3' })
    expect(acceleratorFromKey(key('Numpad5', { alt: true }))).toEqual({ accelerator: 'Alt+num5' })
    expect(acceleratorFromKey(key('F5'))).toEqual({ accelerator: 'F5' })
  })

  it('espera a tecla principal enquanto só modificadores estão apertados', () => {
    expect(acceleratorFromKey(key('ControlLeft', { ctrl: true }))).toEqual({ pending: true })
    expect(acceleratorFromKey(key('ShiftRight', { shift: true }))).toEqual({ pending: true })
  })

  it('recusa atalhos que atrapalham o jogo', () => {
    // Letra sozinha: o atalho global "rouba" a tecla do jogo e do chat.
    expect(err(key('KeyD'))).toMatch(/Ctrl, Alt ou Shift/)
    expect(err(key('KeyC', { ctrl: true }))).toMatch(/copiar/)
    expect(err(key('KeyC', { ctrl: true, alt: true }))).toMatch(/copiar/)
    expect(err(key('KeyV', { ctrl: true }))).toMatch(/colar/)
    expect(err(key('Enter'))).toBeDefined()
  })
})

describe('teclas soltas antes da cópia', () => {
  it('solta os modificadores do atalho que não fazem parte do Ctrl+C', () => {
    expect(modifiersToRelease('Ctrl+D', 'advanced')).toEqual([])
    expect(modifiersToRelease('Ctrl+Shift+D', 'advanced')).toEqual(['shift'])
    expect(modifiersToRelease('Alt+Q', 'simple')).toEqual(['alt'])
    expect(modifiersToRelease('Alt+Q', 'advanced')).toEqual([])
    expect(modifiersToRelease('Super+Shift+F2', 'simple')).toEqual(['shift', 'meta'])
    expect(modifiersToRelease('F5', 'simple')).toEqual([])
  })
})

describe('copyKeyPlan (igual ao Exiled Exchange: não mexe no que o usuário já segura)', () => {
  it('Alt+E no modo avançado: o Alt já está apertado, só aperta o Ctrl', () => {
    expect(copyKeyPlan('Alt+E', 'advanced')).toEqual({ release: [], press: ['ctrl'] })
  })
  it('Ctrl+D no modo avançado: o Ctrl já está apertado, só aperta o Alt', () => {
    expect(copyKeyPlan('Ctrl+D', 'advanced')).toEqual({ release: [], press: ['alt'] })
  })
  it('Ctrl+Shift+D: solta o Shift (senão vira Ctrl+Shift+C)', () => {
    expect(copyKeyPlan('Ctrl+Shift+D', 'advanced')).toEqual({ release: ['shift'], press: ['alt'] })
  })
  it('modo simples com Alt no atalho: solta o Alt', () => {
    expect(copyKeyPlan('Alt+Q', 'simple')).toEqual({ release: ['alt'], press: ['ctrl'] })
  })
  it('tecla sozinha: aperta tudo', () => {
    expect(copyKeyPlan('F5', 'advanced')).toEqual({ release: [], press: ['ctrl', 'alt'] })
    expect(copyKeyPlan('Super+F2', 'simple')).toEqual({ release: ['meta'], press: ['ctrl'] })
  })
})

describe('hotkeyWarning', () => {
  it('avisa quando o atalho do preço usa Alt (Inspect do PoE2)', () => {
    expect(hotkeyWarning('Alt+E')).toMatch(/Alt/)
    expect(hotkeyWarning('Ctrl+Alt+D')).toMatch(/Alt/)
    expect(hotkeyWarning('Ctrl+D')).toBeUndefined()
  })
})
