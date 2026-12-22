/**
 * Digita UM comando no chat do jogo (bind de chat). Sequência, igual à que o jogador faria:
 * Enter (abre o chat) → Ctrl+V (cola o comando) → Enter (envia). O comando passa pelo
 * clipboard porque digitar letra por letra depende do layout do teclado (ABNT2 etc.).
 * Antes de qualquer coisa, confere o comando de novo (checkChatCommand) e solta as teclas
 * do atalho que ainda estão apertadas.
 */
import { clipboard } from 'electron'
import { uIOhook, UiohookKey } from 'uiohook-napi'
import { checkChatCommand } from '../shared/chatBinds'

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

const MODIFIER_KEYS = [
  UiohookKey.Ctrl,
  UiohookKey.CtrlRight,
  UiohookKey.Shift,
  UiohookKey.ShiftRight,
  UiohookKey.Alt,
  UiohookKey.AltRight,
  UiohookKey.Meta,
  UiohookKey.MetaRight
]

export async function sendChatCommand(input: string, restoreClipboard: boolean): Promise<string | undefined> {
  const check = checkChatCommand(input)
  if (!check.ok) return check.reason
  const previous = await clipboard.readText()
  await clipboard.writeText(check.command)
  // Soltar teclas não é uma ação no jogo: evita que ele receba Ctrl+Enter, Shift+Enter...
  for (const k of MODIFIER_KEYS) uIOhook.keyToggle(k, 'up')
  await sleep(40)
  uIOhook.keyTap(UiohookKey.Enter)
  await sleep(60)
  uIOhook.keyTap(UiohookKey.V, [UiohookKey.Ctrl])
  await sleep(60)
  uIOhook.keyTap(UiohookKey.Enter)
  await sleep(80)
  if (restoreClipboard) await clipboard.writeText(previous)
  return undefined
}
