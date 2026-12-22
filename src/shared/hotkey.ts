/**
 * Atalhos globais: converte as teclas apertadas no formato do Electron ("Ctrl+Shift+D")
 * e diz quais modificadores soltar antes de mandar a cópia ao jogo.
 * Funções puras: usadas pela tela (gravar atalho) e pelo processo principal.
 */
import type { CopyMode } from './settings'

export interface KeyInput {
  /** KeyboardEvent.code ("KeyD", "F1", "Digit3", "Numpad5"...). */
  code: string
  ctrl: boolean
  alt: boolean
  shift: boolean
  meta: boolean
}

export type KeyCapture = { accelerator: string } | { pending: true } | { error: string }

const MODIFIER_CODES = /^(Control|Shift|Alt|Meta|OS)(Left|Right)?$/

const SPECIAL: Record<string, string> = {
  Space: 'Space',
  Backquote: '`',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Backslash: '\\',
  Semicolon: ';',
  Quote: "'",
  Comma: ',',
  Period: '.',
  Slash: '/',
  Insert: 'Insert',
  Delete: 'Delete',
  Home: 'Home',
  End: 'End',
  PageUp: 'PageUp',
  PageDown: 'PageDown',
  ArrowUp: 'Up',
  ArrowDown: 'Down',
  ArrowLeft: 'Left',
  ArrowRight: 'Right',
  NumpadAdd: 'numadd',
  NumpadSubtract: 'numsub',
  NumpadMultiply: 'nummult',
  NumpadDivide: 'numdiv',
  NumpadDecimal: 'numdec'
}

function keyName(code: string): string | undefined {
  let m: RegExpMatchArray | null
  if ((m = code.match(/^Key([A-Z])$/))) return m[1]
  if ((m = code.match(/^Digit(\d)$/))) return m[1]
  if ((m = code.match(/^Numpad(\d)$/))) return `num${m[1]}`
  if (/^F([1-9]|1\d|2[0-4])$/.test(code)) return code
  return SPECIAL[code]
}

export function acceleratorFromKey(k: KeyInput): KeyCapture {
  if (MODIFIER_CODES.test(k.code)) return { pending: true }
  const name = keyName(k.code)
  if (!name) return { error: 'Essa tecla não pode ser usada como atalho. Tente uma letra, número ou F1–F12.' }
  const hasModifier = k.ctrl || k.alt || k.shift || k.meta
  const isFunctionKey = /^F\d+$/.test(name)
  if (!hasModifier && !isFunctionKey)
    return {
      error: 'Use Ctrl, Alt ou Shift junto (ex.: Ctrl+D). Uma tecla sozinha atrapalharia o jogo e o chat.'
    }
  if (name === 'C' && k.ctrl && !k.shift && !k.meta)
    return { error: 'Ctrl+C e Ctrl+Alt+C são as teclas de copiar item do jogo. Escolha outra.' }
  if (name === 'V' && k.ctrl && !k.alt && !k.shift && !k.meta)
    return { error: 'Ctrl+V é colar. Escolha outra.' }
  const parts: string[] = []
  if (k.ctrl) parts.push('Ctrl')
  if (k.alt) parts.push('Alt')
  if (k.shift) parts.push('Shift')
  if (k.meta) parts.push('Super')
  parts.push(name)
  return { accelerator: parts.join('+') }
}

export type HeldModifier = 'shift' | 'alt' | 'meta'

/**
 * Quando o atalho dispara, o usuário ainda está segurando as teclas dele. Os modificadores
 * que não fazem parte da cópia (Ctrl+C ou Ctrl+Alt+C) precisam ser soltos, senão o jogo
 * recebe outra combinação (ex.: Ctrl+Shift+C) e não copia nada.
 */
export function modifiersToRelease(accelerator: string, mode: CopyMode): HeldModifier[] {
  const parts = accelerator.split('+').map((p) => p.trim().toLowerCase())
  const out: HeldModifier[] = []
  if (parts.includes('shift')) out.push('shift')
  if (parts.includes('alt') && mode === 'simple') out.push('alt')
  if (parts.some((p) => p === 'super' || p === 'meta' || p === 'cmd' || p === 'command')) out.push('meta')
  return out
}

export type CopyModifier = 'ctrl' | 'alt' | 'shift' | 'meta'

/**
 * Quais teclas mexer para mandar a cópia ao jogo, do jeito do Exiled Exchange:
 *  - `press`: modificadores da cópia que o usuário NÃO está segurando (aperta e solta depois);
 *  - `release`: modificadores do atalho que não fazem parte da cópia (solta antes).
 * Os que o usuário já segura e a cópia usa (ex.: o Alt do Alt+E) ficam como estão: apertar
 * e soltar de novo uma tecla que ele ainda segura bagunça o jogo (no PoE2, Alt é o "Inspect").
 */
export function copyKeyPlan(
  accelerator: string,
  mode: CopyMode
): { release: CopyModifier[]; press: CopyModifier[] } {
  const parts = accelerator.split('+').map((p) => p.trim().toLowerCase())
  const held = new Set<CopyModifier>()
  if (parts.some((p) => p === 'ctrl' || p === 'control' || p === 'commandorcontrol' || p === 'cmdorctrl'))
    held.add('ctrl')
  if (parts.includes('alt')) held.add('alt')
  if (parts.includes('shift')) held.add('shift')
  if (parts.some((p) => p === 'super' || p === 'meta' || p === 'cmd' || p === 'command')) held.add('meta')
  const needed: CopyModifier[] = mode === 'advanced' ? ['ctrl', 'alt'] : ['ctrl']
  const order: CopyModifier[] = ['ctrl', 'alt', 'shift', 'meta']
  return {
    release: order.filter((m) => held.has(m) && !needed.includes(m)),
    press: needed.filter((m) => !held.has(m))
  }
}

/** Aviso para o atalho do preço: Alt no PoE2 é o "Inspect" e atrapalha a cópia. */
export function hotkeyWarning(accelerator: string): string | undefined {
  if (accelerator.split('+').some((p) => p.trim().toLowerCase() === 'alt'))
    return 'Atalhos com Alt podem falhar: no PoE2, segurar Alt é o "Inspect" e às vezes o jogo ignora a cópia. Recomendado: Ctrl+D.'
  return undefined
}
