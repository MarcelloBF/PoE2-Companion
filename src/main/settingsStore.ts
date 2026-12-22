/**
 * Lê e grava as configurações em JSON na pasta de dados do app.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { normalizeSettings, type Settings } from '../shared/settings'

export class SettingsStore {
  private current: Settings

  constructor(private readonly path: string) {
    this.current = this.load()
  }

  get(): Settings {
    return this.current
  }

  update(patch: Partial<Settings>): Settings {
    this.current = normalizeSettings({ ...this.current, ...patch })
    mkdirSync(dirname(this.path), { recursive: true })
    writeFileSync(this.path, JSON.stringify(this.current, null, 2), 'utf8')
    return this.current
  }

  private load(): Settings {
    if (!existsSync(this.path)) return normalizeSettings(undefined)
    try {
      return normalizeSettings(JSON.parse(readFileSync(this.path, 'utf8')))
    } catch {
      // Arquivo corrompido: volta aos padrões (o arquivo é regravado no próximo "salvar").
      return normalizeSettings(undefined)
    }
  }
}
