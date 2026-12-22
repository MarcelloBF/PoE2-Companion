/**
 * Serviço do agente de upgrade (Fase 3) no processo principal: junta o personagem
 * ativo, o perfil de valor, o trade, o PoB headless e o histórico.
 */
import type { Translator } from '../i18n/translator'
import { buildRates } from '../services/currencyRates'
import { StatIndex } from '../services/tradeStats'
import type { Settings } from '../shared/settings'
import type { UpgradeHistoryEntry, UpgradeOverview, UpgradeRequest, UpgradeResult } from '../shared/upgrade'
import { UpgradeAgent } from '../upgrade/agent'
import { UpgradeHistoryStore } from '../upgrade/historyStore'
import { detectNeeds, NEED_OPTIONS, SKILL_LEVEL_LABELS } from '../upgrade/needs'
import type { BuildService } from './buildService'
import type { PobEngine } from './pobEngine'
import type { AppServices } from './services'

export class UpgradeService {
  private readonly history: UpgradeHistoryStore
  private statIndex?: StatIndex
  private running = false

  constructor(
    private readonly services: AppServices,
    private readonly builds: BuildService,
    private readonly translator: Translator,
    private readonly getSettings: () => Settings,
    private readonly pob?: PobEngine
  ) {
    this.history = new UpgradeHistoryStore(services.db)
  }

  overview(): UpgradeOverview {
    const character = this.builds.store.active('character')
    const reference = this.builds.store.active('reference')
    const base: UpgradeOverview = {
      characterName: character?.build.name,
      hasProfile: !!reference,
      pobAvailable: this.pobUsable(),
      maxSearches: this.getSettings().upgradeMaxSearches,
      needOptions: NEED_OPTIONS,
      skillTypes: Object.entries(SKILL_LEVEL_LABELS).map(([id, label]) => ({
        id: id as keyof typeof SKILL_LEVEL_LABELS,
        label
      })),
      detected: []
    }
    if (!character) {
      return { ...base, blocker: 'Importe o seu personagem na aba Personagem (código do Path of Building).' }
    }
    if (character.build.slots.every((s) => !s.item)) {
      return {
        ...base,
        blocker: 'O personagem ativo não tem itens com mods (arquivos do Build Planner não servem aqui).'
      }
    }
    return { ...base, detected: detectNeeds(character.build, reference?.build) }
  }

  async run(request: UpgradeRequest): Promise<UpgradeResult> {
    const character = this.builds.store.active('character')
    if (!character) throw new Error('Importe o seu personagem na aba Personagem.')
    if (this.running) throw new Error('Já existe uma busca do agente em andamento.')
    this.running = true
    try {
      const league = await this.services.resolveLeague()
      const settings = this.getSettings()
      const xml = character.build.pobXml
      const agent = new UpgradeAgent({
        trade: this.services.trade,
        getStats: async () =>
          (this.statIndex ??= new StatIndex((await this.services.trade.getStats()).value)),
        getRates: async () => buildRates((await this.services.ninja.getExchange(league, 'Currency')).value),
        getLeague: () => league,
        translate: (mod) => this.translator.translateMod(mod).text,
        settings: () => ({
          maxSearches: settings.upgradeMaxSearches,
          keepPercent: settings.upgradeKeepPercent,
          status: settings.tradeStatus
        }),
        pobSwap:
          xml && this.pob && this.pobUsable() ? (slot, text) => this.pob!.swap(xml, slot, text) : undefined
      })
      const result = await agent.run(request, character.build, this.builds.getProfile())
      if (!result.error) this.history.save(league, result)
      return result
    } finally {
      this.running = false
    }
  }

  listHistory(): UpgradeHistoryEntry[] {
    return this.history.list()
  }

  getHistory(id: number): UpgradeResult | undefined {
    return this.history.get(id)
  }

  private pobUsable(): boolean {
    return !!this.pob?.isAvailable() && !!this.builds.store.active('character')?.build.pobXml
  }
}
