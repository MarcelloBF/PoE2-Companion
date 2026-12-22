/**
 * Copia o item que está sob o cursor no jogo.
 *
 * Regra 1 do projeto (Termos da GGG): esta é a ÚNICA ação enviada ao jogo,
 * e só uma vez por acionamento do atalho. Simulamos Ctrl+C (ou Ctrl+Alt+C, a
 * cópia avançada), exatamente o que o jogador faria à mão. O app não lê a
 * memória do jogo, não injeta nada e não faz mais nenhuma ação.
 *
 * Como funciona:
 *  1. Guarda o texto atual do clipboard e o limpa.
 *  2. Envia o atalho de cópia (teclas seguradas por alguns ms, como uma pessoa) com o uiohook-napi (biblioteca de teclado usada
 *     por ferramentas da comunidade como o Exiled Exchange 2).
 *  3. Espera até 1,2 s o jogo colocar o texto do item no clipboard.
 *  4. Devolve o clipboard original, se configurado.
 */
import { clipboard } from 'electron'
import { uIOhook, UiohookKey } from 'uiohook-napi'
import { copyKeyPlan, type CopyModifier } from '../shared/hotkey'
import type { CopyMode } from '../shared/settings'

const POLL_INTERVAL_MS = 25
// O jogo às vezes demora mais de 0,5 s para pôr o item no clipboard (tela cheia, loading).
// Esperamos mais em vez de apertar Ctrl+C de novo (seria uma 2ª ação no jogo).
const TIMEOUT_MS = 1200

/** Tempo entre as teclas e quanto o C fica apertado (um quadro do jogo a 60 fps ≈ 17 ms). */
const KEY_GAP_MS = 10
const KEY_HOLD_MS = 30

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export interface CopyAttempt {
  text?: string
  /** Para o log quando falha: o que havia no clipboard no fim da espera. */
  clipboardSample?: string
}

export async function copyItemUnderCursor(
  mode: CopyMode,
  restoreClipboard: boolean,
  /** Atalho que disparou (o usuário ainda está segurando as teclas dele). */
  accelerator: string
): Promise<CopyAttempt> {
  // No Electron 45 o clipboard do processo principal é assíncrono (API no estilo W3C).
  const previous = await clipboard.readText()
  await clipboard.writeText('')

  // Igual ao Exiled Exchange: não aperta nem solta o que o usuário já segura e a cópia usa.
  const plan = copyKeyPlan(accelerator, mode)
  const KEYS: Record<CopyModifier, number[]> = {
    ctrl: [UiohookKey.Ctrl],
    alt: [UiohookKey.Alt],
    shift: [UiohookKey.Shift, UiohookKey.ShiftRight],
    meta: [UiohookKey.Meta, UiohookKey.MetaRight]
  }
  // Soltar uma tecla não é uma ação no jogo: só evita que ele receba, por exemplo, Ctrl+Shift+C.
  for (const m of plan.release) for (const k of KEYS[m]) uIOhook.keyToggle(k, 'up')
  for (const m of plan.press) uIOhook.keyToggle(KEYS[m][0]!, 'down')
  await sleep(KEY_GAP_MS)
  uIOhook.keyToggle(UiohookKey.C, 'down')
  await sleep(KEY_HOLD_MS)
  uIOhook.keyToggle(UiohookKey.C, 'up')
  await sleep(KEY_GAP_MS)
  for (const m of [...plan.press].reverse()) uIOhook.keyToggle(KEYS[m][0]!, 'up')

  let text: string | undefined
  let last = ''
  for (let waited = 0; waited < TIMEOUT_MS; waited += POLL_INTERVAL_MS) {
    await sleep(POLL_INTERVAL_MS)
    last = await clipboard.readText()
    const current = last.replace(/^\uFEFF/, '').trimStart()
    if (current.startsWith('Item Class:') || current.startsWith('Rarity:')) {
      text = current
      break
    }
  }

  if (restoreClipboard) await clipboard.writeText(previous)
  return text ? { text } : { clipboardSample: last.slice(0, 200) }
}
