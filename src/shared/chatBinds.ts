/**
 * Binds de comando de chat: uma tecla digita UM comando no chat do jogo e aperta Enter.
 *
 * Limites (decididos com o usuário, para seguir o espírito dos Termos da GGG):
 *  - uma tecla = um comando, sem sequências nem repetição automática;
 *  - só comandos do próprio jogador (/hideout, /exit, /afk...);
 *  - nada de mensagem para outros jogadores ou canais (whisper, trade, party, global, convite).
 */
export interface ChatBind {
  hotkey: string
  command: string
  enabled: boolean
}

export const MAX_CHAT_BINDS = 12
export const MAX_COMMAND_LENGTH = 60

/** Comandos que falam com outros jogadores, mexem em grupo/trade ou mandam texto para canais. */
const BLOCKED = new Set([
  'invite',
  'kick',
  'tradewith',
  'trade',
  'whisper',
  'w',
  'reply',
  'r',
  'global',
  'party',
  'guild',
  'msg',
  'ignore',
  'unignore',
  'friend',
  'unfriend',
  'leave',
  'accept',
  'decline',
  'local'
])

export type CommandCheck = { ok: true; command: string } | { ok: false; reason: string }

export function checkChatCommand(input: string): CommandCheck {
  const command = input.trim()
  if (/[\r\n]/.test(command)) return { ok: false, reason: 'Só um comando por tecla (sem várias linhas).' }
  if (!command.startsWith('/'))
    return { ok: false, reason: 'O comando precisa começar com / (ex.: /hideout).' }
  if (command.length > MAX_COMMAND_LENGTH)
    return { ok: false, reason: `Comando longo demais (máximo ${MAX_COMMAND_LENGTH} caracteres).` }
  const name = command.slice(1).split(/\s+/)[0]!.toLowerCase()
  if (!name) return { ok: false, reason: 'Escreva o nome do comando depois da /.' }
  if (BLOCKED.has(name))
    return {
      ok: false,
      reason: `/${name} fala com outros jogadores. O app não manda mensagens nem negocia por você.`
    }
  return { ok: true, command }
}

export const SUGGESTED_COMMANDS: Array<{ command: string; label: string }> = [
  { command: '/hideout', label: 'Ir para o hideout' },
  { command: '/exit', label: 'Voltar à seleção de personagem' },
  { command: '/afk', label: 'Marcar como ausente' },
  { command: '/dnd', label: 'Não perturbe' },
  { command: '/deaths', label: 'Ver quantas mortes' },
  { command: '/played', label: 'Tempo jogado' }
]

/** Lê a lista salva (pode ter sido editada à mão) e descarta o que não for válido. */
export function normalizeChatBinds(input: unknown): ChatBind[] {
  if (!Array.isArray(input)) return []
  const out: ChatBind[] = []
  const used = new Set<string>()
  for (const raw of input) {
    if (out.length >= MAX_CHAT_BINDS) break
    if (typeof raw !== 'object' || raw === null) continue
    const r = raw as Record<string, unknown>
    const hotkey = typeof r['hotkey'] === 'string' ? r['hotkey'].trim() : ''
    const check = checkChatCommand(typeof r['command'] === 'string' ? r['command'] : '')
    if (!hotkey || used.has(hotkey) || !check.ok) continue
    used.add(hotkey)
    out.push({ hotkey, command: check.command, enabled: r['enabled'] !== false })
  }
  return out
}
