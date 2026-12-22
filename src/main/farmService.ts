/**
 * Serviço do farm (Fase 4) no processo principal: mercado, estratégias (arquivo
 * editável), sessões e ranking.
 *
 * Arquivos editáveis na pasta de dados do app:
 *   farm/strategies.json  estratégias (criado com 2 exemplos)
 *   farm/mechanics.json   item -> mecânica (criado com o mapeamento inicial)
 * Preços: poe.ninja, sempre pelo cache (regra 3). Nada de polling: só busca quando a
 * tela pede ou quando um registro precisa de preço.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  buildMarket,
  DEFAULT_MECHANICS,
  findOpportunities,
  normalizeMechanics,
  PriceIndex,
  type MechanicsConfig
} from '../farm/market'
import { FarmStore } from '../farm/farmStore'
import { rankSessions } from '../farm/ranking'
import { finishSession, pauseSession, resumeSession, summarizeSession } from '../farm/session'
import { DEFAULT_STRATEGIES, normalizeStrategies, priceStrategy, slugify } from '../farm/strategies'
import type { ParsedItem } from '../parser/types'
import { EXCHANGE_TYPES, ITEM_TYPES, type ExchangeOverview, type ItemOverview } from '../services/poeNinja'
import type {
  FarmEntry,
  FarmOverview,
  FarmSession,
  FarmStrategy,
  MarketOverview,
  NewEntryInput,
  SessionSummary
} from '../shared/farm'
import type { PriceResult } from '../shared/price'
import type { BuildService } from './buildService'
import type { AppServices } from './services'

/** Desvios mínimos (%) para os avisos de câmbio. */
const AVERAGE_THRESHOLD = 15
const PAIR_THRESHOLD = 5

export class FarmService {
  readonly store: FarmStore
  private readonly dir: string

  constructor(
    private readonly services: AppServices,
    private readonly builds: BuildService,
    dataPath: string,
    private readonly getLootHotkey: () => string
  ) {
    this.store = new FarmStore(services.db)
    this.dir = join(dataPath, 'farm')
    mkdirSync(this.dir, { recursive: true })
    if (!existsSync(this.strategiesFile)) this.writeStrategies(DEFAULT_STRATEGIES)
    if (!existsSync(this.mechanicsFile))
      writeFileSync(this.mechanicsFile, JSON.stringify(DEFAULT_MECHANICS, null, 2), 'utf8')
  }

  get strategiesFile(): string {
    return join(this.dir, 'strategies.json')
  }

  get mechanicsFile(): string {
    return join(this.dir, 'mechanics.json')
  }

  // ---------- Arquivos editáveis ----------

  strategies(): FarmStrategy[] {
    try {
      return this.readStrategiesStrict()
    } catch {
      return []
    }
  }

  /**
   * Lê o arquivo e falha se ele estiver com erro de JSON. Usado antes de gravar:
   * assim um erro de digitação no arquivo editado à mão não apaga as estratégias.
   */
  private readStrategiesStrict(): FarmStrategy[] {
    if (!existsSync(this.strategiesFile)) return []
    try {
      return normalizeStrategies(JSON.parse(readFileSync(this.strategiesFile, 'utf8')))
    } catch {
      throw new Error(
        'O arquivo strategies.json está com erro (JSON inválido). Corrija o arquivo antes de salvar pelo app.'
      )
    }
  }

  private writeStrategies(list: FarmStrategy[]): void {
    writeFileSync(this.strategiesFile, JSON.stringify(list, null, 2), 'utf8')
  }

  saveStrategy(strategy: FarmStrategy): FarmStrategy[] {
    const list = this.readStrategiesStrict()
    const clean = normalizeStrategies([{ ...strategy, id: strategy.id || slugify(strategy.name) }])[0]
    if (!clean) throw new Error('Dê um nome para a estratégia.')
    // Ao editar um exemplo, ele deixa de ser exemplo.
    delete clean.example
    const i = list.findIndex((s) => s.id === strategy.id)
    if (i >= 0) list[i] = { ...clean, id: strategy.id }
    else list.push(clean)
    const normalized = normalizeStrategies(list)
    this.writeStrategies(normalized)
    return normalized
  }

  deleteStrategy(id: string): FarmStrategy[] {
    const list = this.readStrategiesStrict().filter((s) => s.id !== id)
    this.writeStrategies(list)
    return list
  }

  private mechanics(): MechanicsConfig {
    try {
      return normalizeMechanics(JSON.parse(readFileSync(this.mechanicsFile, 'utf8')))
    } catch {
      return DEFAULT_MECHANICS
    }
  }

  // ---------- Preços ----------

  private async exchanges(league: string, errors: string[], stale: { value: boolean }) {
    const out: Array<{ type: string; overview: ExchangeOverview }> = []
    for (const type of EXCHANGE_TYPES) {
      try {
        const res = await this.services.ninja.getExchange(league, type)
        if (res.stale) stale.value = true
        out.push({ type, overview: res.value })
      } catch (err) {
        errors.push(`${type}: ${(err as Error).message}`)
      }
    }
    return out
  }

  private async prices(league: string): Promise<PriceIndex> {
    return new PriceIndex(await this.exchanges(league, [], { value: false }))
  }

  /** Preços de currency (Divine) do poe.ninja, pelo cache. Usado também pelo crafting. */
  priceIndex(league: string): Promise<PriceIndex> {
    return this.prices(league)
  }

  async market(): Promise<MarketOverview> {
    const league = await this.services.resolveLeague()
    const errors: string[] = []
    const stale = { value: false }
    const exchanges = await this.exchanges(league, errors, stale)
    const uniques: Array<{ type: string; overview: ItemOverview }> = []
    for (const type of ITEM_TYPES) {
      try {
        const res = await this.services.ninja.getItems(league, type)
        if (res.stale) stale.value = true
        uniques.push({ type, overview: res.value })
      } catch (err) {
        errors.push(`${type}: ${(err as Error).message}`)
      }
    }
    const market = buildMarket({ exchanges, uniques, mechanics: this.mechanics(), topN: 10 })
    const currency = exchanges.find((e) => e.type === 'Currency')?.overview
    return {
      league,
      fetchedAt: Date.now(),
      stale: stale.value,
      errors,
      ...market,
      opportunities: currency
        ? findOpportunities(currency, { averageThreshold: AVERAGE_THRESHOLD, pairThreshold: PAIR_THRESHOLD })
        : []
    }
  }

  // ---------- Visão geral (estratégias, sessão ativa, ranking) ----------

  /** Todas as sessões com os totais (para exportar em CSV). */
  allSessions(): SessionSummary[] {
    const now = Date.now()
    return this.store.list().map((s) => this.summary(s, now))
  }

  async overview(): Promise<FarmOverview> {
    const league = await this.services.resolveLeague()
    const prices = await this.prices(league)
    const now = Date.now()
    const summaries = this.store.list().map((s) => this.summary(s, now))
    const ranking = {
      strategy: rankSessions(summaries, 'strategy'),
      character: rankSessions(summaries, 'character'),
      league: rankSessions(summaries, 'league')
    }
    const strategies = this.strategies().map((s) => {
      const card = priceStrategy(s, prices)
      const history = ranking.strategy.find((r) => r.key === s.name)
      return history ? { ...card, history } : card
    })
    const active = this.store.active()
    return {
      strategies,
      active: active ? this.summary(active, now) : undefined,
      recent: summaries.filter((s) => s.session.status === 'finished').slice(0, 20),
      ranking,
      characterName: this.builds.store.active('character')?.build.name,
      league,
      exaltedPerDivine: prices.exaltedPerDivine,
      lootHotkey: this.getLootHotkey(),
      strategiesFile: this.strategiesFile,
      mechanicsFile: this.mechanicsFile
    }
  }

  private summary(s: FarmSession, now: number): SessionSummary {
    return summarizeSession(s, this.store.entries(s.id), now)
  }

  // ---------- Sessão ----------

  async start(strategyId: string, character: string): Promise<SessionSummary> {
    if (this.store.active())
      throw new Error('Já existe uma sessão aberta. Finalize-a antes de começar outra.')
    const strategy = this.strategies().find((s) => s.id === strategyId)
    if (!strategy) throw new Error('Estratégia não encontrada.')
    const league = await this.services.resolveLeague()
    const prices = await this.prices(league)
    const now = Date.now()
    const session = this.store.create({
      strategyId: strategy.id,
      strategyName: strategy.name,
      mechanic: strategy.mechanic,
      character: character.trim() || 'Sem nome',
      league,
      startedAt: now,
      activeMs: 0,
      runningSince: now,
      maps: 0,
      status: 'running',
      exaltedPerDivine: prices.exaltedPerDivine
    })
    return this.summary(session, now)
  }

  private requireActive(): FarmSession {
    const s = this.store.active()
    if (!s) throw new Error('Nenhuma sessão de farm aberta.')
    return s
  }

  pause(): SessionSummary {
    const now = Date.now()
    const s = pauseSession(this.requireActive(), now)
    this.store.update(s)
    return this.summary(s, now)
  }

  resume(): SessionSummary {
    const now = Date.now()
    const s = resumeSession(this.requireActive(), now)
    this.store.update(s)
    return this.summary(s, now)
  }

  finish(): SessionSummary {
    const now = Date.now()
    const s = finishSession(this.requireActive(), now)
    this.store.update(s)
    return this.summary(s, now)
  }

  /** "+1 mapa": registra os custos por mapa da estratégia (preços de agora) e soma 1 mapa. */
  async addMap(): Promise<SessionSummary> {
    const s = this.requireActive()
    const strategy = this.strategies().find((x) => x.id === s.strategyId)
    const prices = await this.prices(s.league)
    const now = Date.now()
    if (strategy) {
      const card = priceStrategy(strategy, prices)
      for (const c of card.costs) {
        if (c.unitDivine === undefined || c.quantity <= 0) continue
        this.store.addEntry({
          sessionId: s.id,
          at: now,
          kind: 'cost',
          name: c.name,
          quantity: c.quantity,
          unitDivine: c.unitDivine,
          totalDivine: c.unitDivine * c.quantity,
          source: c.source === 'manual' ? 'manual' : 'ninja',
          map: true
        })
      }
    }
    const updated = { ...s, maps: s.maps + 1 }
    this.store.update(updated)
    return this.summary(updated, now)
  }

  /** Registro manual (gasto ou loot). Sem preço informado, busca no poe.ninja pelo nome. */
  async addEntry(input: NewEntryInput): Promise<SessionSummary> {
    const s = this.requireActive()
    const quantity = input.quantity > 0 ? input.quantity : 1
    let unitDivine: number | undefined
    let source: FarmEntry['source'] = 'manual'
    if (input.unitPrice && input.unitPrice.amount >= 0) {
      const perDivine = s.exaltedPerDivine ?? (await this.prices(s.league)).exaltedPerDivine
      unitDivine =
        input.unitPrice.currency === 'divine'
          ? input.unitPrice.amount
          : perDivine
            ? input.unitPrice.amount / perDivine
            : undefined
      if (unitDivine === undefined)
        throw new Error('Sem a cotação do Exalted agora: informe o preço em Divine.')
    } else {
      unitDivine = (await this.prices(s.league)).divine(input.name)
      source = 'ninja'
      if (unitDivine === undefined)
        throw new Error(`"${input.name}" não tem preço no poe.ninja. Informe o preço manualmente.`)
    }
    const now = Date.now()
    this.store.addEntry({
      sessionId: s.id,
      at: now,
      kind: input.kind,
      name: input.name.trim() || 'Sem nome',
      quantity,
      unitDivine,
      totalDivine: unitDivine * quantity,
      source,
      map: input.map
    })
    let updated = s
    if (input.map) {
      updated = { ...s, maps: s.maps + 1 }
      this.store.update(updated)
    }
    return this.summary(updated, now)
  }

  removeEntry(id: number): SessionSummary | undefined {
    const removed = this.store.removeEntry(id)
    const s = removed ? this.store.get(removed.sessionId) : undefined
    if (!s) return undefined
    let updated = s
    if (removed?.map && s.maps > 0 && removed.kind === 'cost') {
      // Só desconta o mapa se não sobrou outro custo daquele mesmo "+1 mapa".
      const sameMoment = this.store.entries(s.id).some((e) => e.map && e.at === removed.at)
      if (!sameMoment) {
        updated = { ...s, maps: s.maps - 1 }
        this.store.update(updated)
      }
    }
    return this.summary(updated, Date.now())
  }

  deleteSession(id: number): void {
    this.store.remove(id)
  }

  /**
   * Hotkey "adicionar ao loot": soma o resultado do price check à sessão aberta.
   * Currency em pilha usa a quantidade; itens do trade usam a mediana (ou o mais barato).
   * Devolve a mensagem para o overlay.
   */
  addLootFromPriceCheck(item: ParsedItem, price: PriceResult): string {
    const s = this.store.active()
    if (!s) return 'Nenhuma sessão de farm aberta: o item não foi somado ao loot.'
    const unit = price.source === 'trade' ? (price.medianDivine ?? price.unitDivine) : price.unitDivine
    if (unit === undefined) return 'Item sem preço: não foi somado ao loot. Use a entrada manual.'
    const quantity = item.stackSize?.current ?? 1
    const name = item.name ? `${item.name} ${item.baseType}` : item.baseType || item.typeLine
    this.store.addEntry({
      sessionId: s.id,
      at: Date.now(),
      kind: 'loot',
      name,
      quantity,
      unitDivine: unit,
      totalDivine: unit * quantity,
      source: price.source === 'trade' ? 'trade' : 'ninja'
    })
    const total = unit * quantity
    const ex = s.exaltedPerDivine ? total * s.exaltedPerDivine : undefined
    const value = ex !== undefined && total < 1 ? `${ex.toFixed(1)} Exalted` : `${total.toFixed(2)} Divine`
    return `Somado ao loot da sessão "${s.strategyName}": ${quantity > 1 ? `${quantity}× ` : ''}${name} (${value}).`
  }
}
