/**
 * Painel por cima do jogo (Build, Craft, Árvore). Abre e fecha pelo atalho do painel.
 *
 * Diferente do overlay de preço, ele NÃO fecha ao clicar no jogo: dá para seguir o passo a
 * passo do craft enquanto joga. Só mostra informação; nunca envia nada ao jogo (regra 1).
 * Como o overlay, só aparece por cima em modo "Janela" ou "Janela sem bordas".
 */
import { BrowserWindow, screen, type Rectangle } from 'electron'
import { IpcChannel } from '../shared/ipc'
import { APP_ICON } from './appIcon'

const WIDTH = 560
const HEIGHT = 720

export class PanelWindow {
  private win?: BrowserWindow
  /** Onde o usuário deixou o painel (vale enquanto o app estiver aberto). */
  private lastBounds?: Rectangle

  constructor(
    private readonly preloadPath: string,
    private readonly loadPage: (win: BrowserWindow, hash: string) => void
  ) {}

  toggle(): void {
    if (this.win && !this.win.isDestroyed() && this.win.isVisible()) this.hide()
    else this.show()
  }

  show(): void {
    const win = this.ensureWindow()
    if (!this.lastBounds) {
      // Primeira vez: encosta na direita da tela onde está o mouse (o jogo costuma estar nela).
      const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea
      const height = Math.min(HEIGHT, area.height - 40)
      this.lastBounds = {
        x: area.x + area.width - WIDTH - 20,
        y: area.y + Math.round((area.height - height) / 2),
        width: WIDTH,
        height
      }
    }
    win.setBounds(this.lastBounds)
    win.show()
    win.focus()
    win.webContents.send(IpcChannel.PanelShown)
  }

  hide(): void {
    if (!this.win || this.win.isDestroyed()) return
    this.lastBounds = this.win.getBounds()
    this.win.hide()
  }

  private ensureWindow(): BrowserWindow {
    if (this.win && !this.win.isDestroyed()) return this.win
    const win = new BrowserWindow({
      width: WIDTH,
      height: HEIGHT,
      minWidth: 380,
      minHeight: 360,
      icon: APP_ICON,
      show: false,
      frame: false,
      transparent: true,
      resizable: true,
      skipTaskbar: true,
      alwaysOnTop: true,
      fullscreenable: false,
      webPreferences: {
        preload: this.preloadPath,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true
      }
    })
    win.setAlwaysOnTop(true, 'screen-saver')
    win.on('close', (e) => {
      // Fechar = esconder (abre de novo rápido, no mesmo lugar).
      e.preventDefault()
      this.hide()
    })
    this.loadPage(win, 'panel')
    this.win = win
    return win
  }

  /** Ao sair do app a janela precisa fechar de verdade. */
  destroy(): void {
    if (this.win && !this.win.isDestroyed()) this.win.destroy()
  }
}
