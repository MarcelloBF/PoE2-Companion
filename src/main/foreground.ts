/**
 * Diz qual janela está na frente (só o título), para os binds de chat só digitarem
 * quando o jogo está em foco. Usa um PowerShell que fica aberto em segundo plano e
 * responde na hora (abrir um novo a cada tecla levaria ~1 s). Não lê nada do jogo.
 */
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'

const SCRIPT = `
Add-Type @"
using System; using System.Text; using System.Runtime.InteropServices;
public static class Fg {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
}
"@
[Console]::OutputEncoding = [Text.Encoding]::UTF8
while ($null -ne ($line = [Console]::In.ReadLine())) {
  $sb = New-Object Text.StringBuilder 512
  [void][Fg]::GetWindowText([Fg]::GetForegroundWindow(), $sb, 512)
  [Console]::Out.WriteLine("T:" + $sb.ToString())
}
`

export class ForegroundWindow {
  private ps: ChildProcessWithoutNullStreams | undefined
  private buffer = ''
  private waiting: Array<(title: string | undefined) => void> = []

  private start(): ChildProcessWithoutNullStreams {
    if (this.ps && this.ps.exitCode === null) return this.ps
    const ps = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '-'], {
      windowsHide: true
    })
    ps.stdout.setEncoding('utf8')
    ps.stdout.on('data', (chunk: string) => {
      this.buffer += chunk
      let nl: number
      while ((nl = this.buffer.indexOf('\n')) >= 0) {
        const line = this.buffer.slice(0, nl).replace(/\r$/, '')
        this.buffer = this.buffer.slice(nl + 1)
        if (line.startsWith('T:')) this.waiting.shift()?.(line.slice(2))
      }
    })
    ps.on('exit', () => {
      for (const w of this.waiting.splice(0)) w(undefined)
      this.ps = undefined
    })
    ps.stdin.write(SCRIPT + '\n')
    this.ps = ps
    return ps
  }

  /** Deixa o PowerShell pronto (a 1ª resposta demora ~2 s por compilar o trecho em C#). */
  warmUp(): void {
    void this.title()
  }

  /** Título da janela em foco, ou undefined se não deu para saber a tempo. */
  title(): Promise<string | undefined> {
    if (process.platform !== 'win32') return Promise.resolve(undefined)
    const ps = this.start()
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        const i = this.waiting.indexOf(done)
        if (i >= 0) this.waiting.splice(i, 1)
        resolve(undefined)
      }, 5000)
      const done = (t: string | undefined) => {
        clearTimeout(timer)
        resolve(t)
      }
      this.waiting.push(done)
      ps.stdin.write('?\n')
    })
  }

  dispose(): void {
    this.ps?.kill()
    this.ps = undefined
  }
}

/** O jogo se chama "Path of Exile 2" na barra de título. */
export const isGameWindow = (title: string | undefined): boolean =>
  !!title && /^Path of Exile( 2)?$/.test(title.trim())
