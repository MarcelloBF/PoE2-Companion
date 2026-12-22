import { describe, expect, it } from 'vitest'
import { checkChatCommand, normalizeChatBinds, SUGGESTED_COMMANDS } from './chatBinds'

describe('checkChatCommand', () => {
  it('aceita comandos do próprio jogador', () => {
    expect(checkChatCommand('/hideout')).toEqual({ ok: true, command: '/hideout' })
    expect(checkChatCommand('  /exit ')).toEqual({ ok: true, command: '/exit' })
    expect(checkChatCommand('/afk farmando')).toEqual({ ok: true, command: '/afk farmando' })
  })

  it('exige que comece com /', () => {
    expect(checkChatCommand('hideout')).toMatchObject({ ok: false })
    expect(checkChatCommand('')).toMatchObject({ ok: false })
  })

  it('bloqueia mensagens para outros jogadores e canais', () => {
    for (const c of ['@Fulano oi', '#wtb divine', '$wts', '%party', '&guild'])
      expect(checkChatCommand(c)).toMatchObject({ ok: false })
    for (const c of [
      '/invite Fulano',
      '/kick X',
      '/tradewith X',
      '/whisper X oi',
      '/w X',
      '/reply oi',
      '/r oi',
      '/global 820',
      '/trade 1'
    ])
      expect(checkChatCommand(c)).toMatchObject({ ok: false })
  })

  it('bloqueia várias linhas e textos longos', () => {
    expect(checkChatCommand('/hideout\n/exit')).toMatchObject({ ok: false })
    expect(checkChatCommand('/afk ' + 'x'.repeat(100))).toMatchObject({ ok: false })
  })

  it('as sugestões são todas válidas', () => {
    for (const s of SUGGESTED_COMMANDS) expect(checkChatCommand(s.command).ok).toBe(true)
  })
})

describe('normalizeChatBinds', () => {
  it('descarta entradas inválidas, repetidas e limita a quantidade', () => {
    const out = normalizeChatBinds([
      { hotkey: 'F5', command: '/hideout', enabled: true },
      { hotkey: 'F5', command: '/exit', enabled: true },
      { hotkey: 'F6', command: '@x oi', enabled: true },
      { hotkey: '', command: '/exit' },
      'lixo',
      { hotkey: 'F7', command: '/exit' }
    ])
    expect(out).toEqual([
      { hotkey: 'F5', command: '/hideout', enabled: true },
      { hotkey: 'F7', command: '/exit', enabled: true }
    ])
    expect(normalizeChatBinds(undefined)).toEqual([])
    const many = Array.from({ length: 30 }, (_, i) => ({ hotkey: `Ctrl+${i}`, command: '/exit' }))
    expect(normalizeChatBinds(many)).toHaveLength(12)
  })
})
