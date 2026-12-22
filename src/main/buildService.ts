/**
 * Serviço de builds do processo principal (Fase 2): importa, salva, compara,
 * estima custo de itens e cuida do perfil de valor.
 */
import { readdir, readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, join } from 'node:path'
import { BuildStore } from '../build/buildStore'
import { compareBuilds, itemClassForSlot } from '../build/compare'
import { BuildImportError, importFromFile, importFromText } from '../build/importer'
import { PobCodeError } from '../build/pobCode'
import { generateProfile, normalizeProfile } from '../build/profile'
import type { Translator } from '../i18n/translator'
import type { HttpClient } from '../services/http'
import type {
  BuildComparison,
  BuildProfile,
  BuildRole,
  ImportInput,
  ImportResult,
  SavedBuildInfo,
  SlotCostResult
} from '../shared/build'
import type { PobSwapResult } from '../shared/pob'
import type { PobEngine } from './pobEngine'
import type { AppServices } from './services'

/** Pasta padrão do Build Planner (documentação da GGG). */
export function buildPlannerFolder(documents = join(homedir(), 'Documents')): string {
  return join(documents, 'My Games', 'Path of Exile 2', 'BuildPlanner')
}

export class BuildService {
  readonly store: BuildStore

  constructor(
    private readonly services: AppServices,
    private readonly http: HttpClient,
    private readonly translator: Translator,
    private readonly plannerFolder: string,
    private readonly pob?: PobEngine
  ) {
    this.store = new BuildStore(services.db)
  }

  async import(input: ImportInput, role: BuildRole): Promise<ImportResult> {
    try {
      let build
      if (input.kind === 'text') {
        build = await importFromText(input.text, { fetchText: (url) => this.http.getText(url) })
      } else if (input.kind === 'file') {
        build = importFromFile(input.fileName, input.content)
      } else {
        // Só aceita nomes de arquivo dentro da pasta do Build Planner (sem "..").
        const name = basename(input.fileName)
        const content = await readFile(join(this.plannerFolder, name), 'utf8')
        build = importFromFile(name, content)
      }
      if (role === 'character' && build.source === 'buildplanner-file') {
        build.warnings.push(
          'Arquivos do Build Planner descrevem um plano, não o seu personagem. Para o personagem, use o código do PoB.'
        )
      }
      const saved = this.store.save(role, build)
      return { build: saved }
    } catch (err) {
      if (err instanceof BuildImportError || err instanceof PobCodeError) return { error: err.message }
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return { error: 'Arquivo não encontrado.' }
      return {
        error: err instanceof Error ? `Não consegui importar: ${err.message}` : 'Não consegui importar.'
      }
    }
  }

  compare(): BuildComparison {
    return compareBuilds(this.store.active('reference')?.build, this.store.active('character')?.build)
  }

  /**
   * Quanto custa um item parecido com o da referência no slot.
   * Usa o mesmo price check da Fase 1: únicos pelo poe.ninja (cache), raros com 1 busca no trade.
   */
  async estimateSlotCost(slot: string): Promise<SlotCostResult> {
    const ref = this.store.active('reference')?.build.slots.find((s) => s.slot === slot)?.item
    if (!ref) return { slot, error: 'A referência não tem item neste slot.' }
    const item = { ...ref, itemClass: ref.itemClass || itemClassForSlot(slot) }
    try {
      await this.services.resolveLeague().then((league) => this.services.setLeague(league))
      const price = await this.services.priceChecker.check(item)
      if (!item.itemClass)
        price.notes.push('A classe da arma não vem no código do PoB: a busca procurou só pelos mods.')
      if (price.source === 'trade')
        price.notes.push(
          'Busca por um item parecido com o da referência (mods com pelo menos a % configurada do valor).'
        )
      return { slot, price }
    } catch (err) {
      return { slot, error: err instanceof Error ? err.message : String(err) }
    }
  }

  getProfile(): BuildProfile | undefined {
    const active = this.store.active('reference')
    if (!active) return undefined
    const saved = this.store.getProfile(active.id)
    if (saved) return saved
    const profile = generateProfile(active.build, active.id, (t) => this.label(t))
    this.store.saveProfile(active.id, profile)
    return profile
  }

  saveProfile(profile: BuildProfile): BuildProfile {
    const clean = normalizeProfile(profile)
    this.store.saveProfile(clean.buildId, clean)
    return clean
  }

  resetProfile(): BuildProfile | undefined {
    const active = this.store.active('reference')
    if (!active) return undefined
    this.store.saveProfile(active.id, undefined)
    return this.getProfile()
  }

  /**
   * Recalcula os stats da build ativa com o Path of Building headless.
   * Útil quando o código veio sem stats ou de outra versão do PoB.
   */
  async recalcWithPob(role: BuildRole): Promise<{ build?: SavedBuildInfo; error?: string }> {
    const active = this.store.active(role)
    if (!active) return { error: 'Nenhuma build ativa.' }
    if (!active.build.pobXml)
      return {
        error: 'Esta build não veio de um código do PoB (arquivos do Build Planner não podem ser calculados).'
      }
    if (!this.pob) return { error: 'Path of Building não configurado.' }
    try {
      const res = await this.pob.calc(active.build.pobXml)
      const updated = {
        ...active.build,
        stats: { ...active.build.stats, ...res.stats },
        className: res.info.className ?? active.build.className,
        ascendancy: res.info.ascendancy ?? active.build.ascendancy,
        level: res.info.level ?? active.build.level,
        mainSkill: res.info.mainSkill ?? active.build.mainSkill,
        statsRecalculatedAt: Date.now()
      }
      this.store.update(active.id, updated)
      return { build: this.store.info(active.id) }
    } catch (err) {
      return { error: err instanceof Error ? err.message : String(err) }
    }
  }

  /** "E se eu equipar este item?" no meu personagem ativo, calculado pelo PoB. */
  async swapItem(slot: string, itemText: string): Promise<{ result?: PobSwapResult; error?: string }> {
    const active = this.store.active('character')
    if (!active?.build.pobXml)
      return { error: 'Importe o seu personagem com um código do Path of Building primeiro.' }
    if (!this.pob) return { error: 'Path of Building não configurado.' }
    if (!itemText.trim()) return { error: 'Cole o texto do item (Ctrl+C no jogo).' }
    try {
      return { result: await this.pob.swap(active.build.pobXml, slot, itemText) }
    } catch (err) {
      return { error: err instanceof Error ? err.message : String(err) }
    }
  }

  async listPlannerFiles(): Promise<{ folder: string; files: string[] }> {
    try {
      const files = (await readdir(this.plannerFolder)).filter((f) => /\.build$/i.test(f))
      return { folder: this.plannerFolder, files }
    } catch {
      return { folder: this.plannerFolder, files: [] }
    }
  }

  private label(template: string): string {
    const t = this.translator.translateTemplate(template)
    // "+# de Vida máxima" -> "X de Vida máxima" (mais legível numa lista de pesos)
    return (t ?? template).replace(/\+?#/g, 'X')
  }
}
