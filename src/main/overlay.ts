/**
 * Janela do overlay: pequena, sem borda, sempre por cima, aberta perto do cursor.
 *
 * Observação: para aparecer por cima do jogo, o PoE2 precisa estar em modo
 * "Janela" ou "Janela sem bordas" (tela cheia exclusiva fica sempre na frente).
 */
import { BrowserWindow, globalShortcut, screen } from 'electron'
import { IpcChannel, type OverlayState } from '../shared/ipc'

const WIDTH = 420
const HEIGHT = 560
/** Distância (px) que o mouse precisa se afastar para o overlay fechar sozinho. */
const AWAY_PX = 350

export class OverlayWindow {
  private win?: BrowserWindow
  private ready = false
  private pending?: OverlayState
  private cursorTimer?: ReturnType<typeof setInterval>

  constructor(
    private readonly preloadPath: string,
    private readonly loadPage: (win: BrowserWindow, hash: string) => void
  ) {}

  /** Mostra o overlay perto do cursor (sem roubar o lugar onde o mouse está). */
  showNearCursor(): void {
    const win = this.ensureWindow()
    const cursor = screen.getCursorScreenPoint()
    const area = screen.getDisplayNearestPoint(cursor).workArea
    // Abre à direita do cursor; se não couber, à esquerda. Sempre dentro da tela.
    let x = cursor.x + 24
    if (x + WIDTH > area.x + area.width) x = cursor.x - WIDTH - 24
    const y = Math.min(Math.max(area.y, cursor.y - 80), area.y + area.height - HEIGHT)
    win.setBounds({ x: Math.max(area.x, x), y, width: WIDTH, height: HEIGHT })
    // NÃO pega o foco: o jogo precisa continuar na frente, senão o próximo atalho
    // mandaria o Ctrl+C para o overlay e nada seria copiado (era o "Nenhum item copiado").
    win.showInactive()
    this.watchCursor(cursor)
    this.grabEscape()
  }

  /**
   * Como o overlay não pega o foco, o Esc iria para o jogo. Enquanto ele está aberto, o app
   * "segura" o Esc só para fechá-lo (não aperta nada no jogo); ao fechar, devolve a tecla.
   */
  private grabEscape(): void {
    if (globalShortcut.isRegistered('Escape')) return
    try {
      globalShortcut.register('Escape', () => this.hide())
    } catch {
      // sem o Esc, ainda fecha afastando o mouse ou no ×
    }
  }

  private releaseEscape(): void {
    if (globalShortcut.isRegistered('Escape')) globalShortcut.unregister('Escape')
  }

  /** Fecha sozinho quando o mouse se afasta bastante do lugar onde abriu e do próprio overlay. */
  private watchCursor(origin: { x: number; y: number }): void {
    if (this.cursorTimer) clearInterval(this.cursorTimer)
    this.cursorTimer = setInterval(() => {
      const win = this.win
      if (!win || win.isDestroyed() || !win.isVisible()) return this.stopWatching()
      const p = screen.getCursorScreenPoint()
      const b = win.getBounds()
      const insideOverlay = p.x >= b.x && p.x <= b.x + b.width && p.y >= b.y && p.y <= b.y + b.height
      if (!insideOverlay && Math.hypot(p.x - origin.x, p.y - origin.y) > AWAY_PX) this.hide()
    }, 250)
  }

  private stopWatching(): void {
    if (this.cursorTimer) clearInterval(this.cursorTimer)
    this.cursorTimer = undefined
  }

  send(state: OverlayState): void {
    if (!this.win || !this.ready) {
      this.pending = state
      return
    }
    this.win.webContents.send(IpcChannel.OverlayState, state)
  }

  hide(): void {
    this.stopWatching()
    this.releaseEscape()
    this.win?.hide()
  }

  isVisible(): boolean {
    return !!this.win && !this.win.isDestroyed() && this.win.isVisible()
  }

  private ensureWindow(): BrowserWindow {
    if (this.win && !this.win.isDestroyed()) return this.win

    const win = new BrowserWindow({
      width: WIDTH,
      height: HEIGHT,
      show: false,
      frame: false,
      transparent: true,
      resizable: false,
      skipTaskbar: true,
      // Clicar nos botões do overlay também não pode tirar o foco do jogo.
      focusable: false,
      alwaysOnTop: true,
      fullscreenable: false,
      webPreferences: {
        preload: this.preloadPath,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true
      }
    })
    // Nível "screen-saver" fica acima de janelas sem borda, inclusive do jogo.
    win.setAlwaysOnTop(true, 'screen-saver')
    // Fecha ao clicar fora (o usuário volta para o jogo).
    win.on('blur', () => win.hide())
    win.webContents.on('did-finish-load', () => {
      this.ready = true
      if (this.pending) {
        win.webContents.send(IpcChannel.OverlayState, this.pending)
        this.pending = undefined
      }
    })
    this.loadPage(win, 'overlay')
    this.win = win
    this.ready = false
    return win
  }
}
