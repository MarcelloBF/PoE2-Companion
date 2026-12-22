/**
 * Decide como precificar um item e junta os resultados.
 *
 *   Currency/fragmentos/runas/essences... -> poe.ninja (exchange overview)
 *   Únicos                                -> poe.ninja (item overview);
 *                                            se não achar, busca no trade
 *   Raros                                 -> trade, com busca pelos mods
 *   Gemas, waystones, normais, mágicos    -> trade, busca por tipo
 *
 * Cada price check faz no máximo 1 busca + 1 fetch. Raros começam no nível do meio (veja
 * buildRareQueryLadder); abrir ou apertar a busca é um clique do usuário. O RateLimiter
 * controla o ritmo.
 */
import { resolveMagicBase } from '../parser/itemParser'
import type { ParsedItem } from '../parser/types'
import {
  DEFAULT_SEARCH_LEVEL,
  type FilterChoice,
  type PricedListing,
  type PriceResult,
  type SearchLevel
} from '../shared/price'
import { buildRates, divineToExalted, toDivine, type CurrencyRates } from './currencyRates'
import {
  EXCHANGE_TYPES,
  type ExchangeOverview,
  type ExchangeType,
  type ItemOverviewLine,
  type ItemOverviewType,
  type PoeNinjaClient
} from './poeNinja'
import { applyChoices, buildCustomQuery, editableFilters } from './customQuery'
import {
  buildRareQueryLadder,
  buildTypeQuery,
  levelPercent,
  type BuiltQuery,
  type RareQueryOptions
} from './rareQuery'
import { TradeClient, type TradeListing, type TradeStaticGroup } from './trade'
import { StatIndex } from './tradeStats'

// ---------- Funções puras (testadas sem rede) ----------

/** Tipo do item overview do poe.ninja para cada "Item Class" de único. */
export function uniqueOverviewTypeFor(itemClass: string): ItemOverviewType | undefined {
  if (/Flask/.test(itemClass)) return 'UniqueFlasks'
  if (/Charm/.test(itemClass)) return 'UniqueCharms'
  if (/Jewel/.test(itemClass)) return 'UniqueJewels'
  if (/Relic/.test(itemClass)) return 'UniqueSanctumRelics'
  if (/Tablet/.test(itemClass)) return 'UniqueTablets'
  if (/^(Rings|Amulets|Belts)$/.test(itemClass)) return 'UniqueAccessories'
  if (/^(Helmets|Body Armours|Gloves|Boots|Shields|Bucklers|Foci|Quivers)$/.test(itemClass))
    return 'UniqueArmours'
  if (itemClass) return 'UniqueWeapons'
  return undefined
}

/** Escolhe a linha do poe.ninja que corresponde ao único (respeitando "corrompido"). */
export function findUniqueLine(item: ParsedItem, lines: ItemOverviewLine[]): ItemOverviewLine | undefined {
  const candidates = item.name
    ? lines.filter((l) => l.name === item.name && (!item.baseType || l.baseType === item.baseType))
    : lines.filter((l) => l.baseType === item.baseType)
  if (candidates.length === 0) return undefined
  // Único não identificado: só dá para afirmar o preço se existir um único com essa base.
  if (!item.name && new Set(candidates.map((c) => c.name)).size > 1) return undefined

  const sameCorruption = candidates.filter((c) => !!c.corrupted === item.corrupted)
  const pool = sameCorruption.length > 0 ? sameCorruption : candidates
  // Entre variantes, a com mais anúncios é a referência mais confiável.
  return [...pool].sort((a, b) => (b.listingCount ?? 0) - (a.listingCount ?? 0))[0]
}

/**
 * Grupo do /data/static do trade -> tipo do exchange do poe.ninja.
 * Os nomes coincidem, exceto "Vaal" (o poe.ninja põe esses itens em "Currency").
 */
export function exchangeTypeForStaticGroup(groupId: string): ExchangeType | undefined {
  if (groupId === 'Vaal') return 'Currency'
  return (EXCHANGE_TYPES as readonly string[]).includes(groupId) ? (groupId as ExchangeType) : undefined
}

/** Procura o nome do item na lista de currencies do trade (/data/static). */
export function findStaticEntry(
  name: string,
  groups: TradeStaticGroup[]
): { id: string; group: string } | undefined {
  for (const group of groups) {
    const entry = group.entries.find((e) => e.text === name)
    if (entry) return { id: entry.id, group: group.id }
  }
  return undefined
}

/** Converte anúncios para Divine/Exalted, ordena e calcula a mediana. */
export function summarizeListings(
  listings: TradeListing[],
  rates: CurrencyRates,
  maxShown = 5
): { shown: PricedListing[]; medianDivine?: number; unknownCurrencies: string[] } {
  const priced: PricedListing[] = []
  const unknown = new Set<string>()
  for (const l of listings) {
    const p = l.listing.price
    if (!p) continue
    const divine = toDivine(rates, p.amount, p.currency)
    if (divine === undefined) unknown.add(p.currency)
    priced.push({
      amount: p.amount,
      currency: p.currency,
      currencyName: rates.names.get(p.currency) ?? p.currency,
      divine,
      exalted: divine === undefined ? undefined : divineToExalted(rates, divine),
      indexed: l.listing.indexed,
      whisper: l.listing.whisper
    })
  }
  const known = priced.filter((p) => p.divine !== undefined).sort((a, b) => a.divine! - b.divine!)
  return {
    shown: known.slice(0, maxShown),
    medianDivine: median(known.map((p) => p.divine!)),
    unknownCurrencies: [...unknown]
  }
}

export function median(values: number[]): number | undefined {
  if (values.length === 0) return undefined
  const s = [...values].sort((a, b) => a - b)
  const mid = Math.floor(s.length / 2)
  return s.length % 2 === 1 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2
}

// ---------- Orquestração (usa os clientes HTTP) ----------

export interface PriceCheckerDeps {
  ninja: PoeNinjaClient
  trade: TradeClient
  getLeague: () => string
  getQueryOptions: () => RareQueryOptions
  now?: () => number
}

/** Com menos anúncios que isto, avisamos que o preço é pouco confiável. */
const LOW_LISTINGS = 5

/** No price check a pessoa está esperando no jogo: espera curta tudo bem; longa, avisa na hora. */
const INTERACTIVE = { maxWaitMs: 10_000 }

export class PriceChecker {
  private statIndex?: StatIndex
  private knownBases?: string[]

  constructor(private readonly deps: PriceCheckerDeps) {}

  /**
   * `level` só vale para raros (e mágicos com mods); os outros têm uma busca única.
   * Com `choices`, busca exatamente os filtros que o usuário marcou.
   */
  async check(
    item: ParsedItem,
    level: SearchLevel = DEFAULT_SEARCH_LEVEL,
    choices?: FilterChoice[]
  ): Promise<PriceResult> {
    const league = this.deps.getLeague()
    const now = this.deps.now?.() ?? Date.now()
    const base: PriceResult = { source: 'none', league, notes: [], pricedAt: now }

    const exchangeRes = await this.deps.ninja.getExchange(league, 'Currency')
    const rates = buildRates(exchangeRes.value)
    if (exchangeRes.stale) base.notes.push('Sem conexão com o poe.ninja: usando preços antigos do cache.')

    if (item.unidentified && item.rarity === 'Rare') {
      base.notes.push('Item raro não identificado: identifique para ver o preço pelos mods.')
      return base
    }

    if (item.rarity === 'Currency' || item.stackSize) {
      const fromExchange = await this.priceFromExchange(item, rates, base, league)
      if (fromExchange) return fromExchange
    }

    if (item.rarity === 'Unique') {
      const fromNinja = await this.priceUniqueFromNinja(item, rates, base, league)
      if (fromNinja) return fromNinja
      base.notes.push('Único não encontrado no poe.ninja: buscando no trade.')
    }

    if (item.rarity === 'Currency') {
      base.notes.push('Esta currency não tem preço no poe.ninja.')
      return base
    }

    return this.priceFromTrade(item, rates, base, league, level, choices)
  }

  private async priceFromExchange(
    item: ParsedItem,
    rates: CurrencyRates,
    base: PriceResult,
    league: string
  ): Promise<PriceResult | undefined> {
    const staticGroups = (await this.deps.trade.getStatic()).value
    const entry = findStaticEntry(item.baseType, staticGroups)
    const type = entry ? exchangeTypeForStaticGroup(entry.group) : undefined
    if (!entry || !type) return undefined

    // A categoria "Currency" já está em cache (foi usada para as taxas), então
    // repetir a chamada não gera requisição nova.
    const overview: ExchangeOverview = (await this.deps.ninja.getExchange(league, type)).value
    const line = overview.lines.find((l) => l.id === entry.id)
    if (!line) return undefined

    const unitDivine = line.primaryValue
    const stack = item.stackSize?.current ?? 1
    return {
      ...base,
      source: 'ninja-exchange',
      unitDivine,
      unitExalted: divineToExalted(rates, unitDivine),
      stackSize: stack,
      totalDivine: unitDivine * stack,
      totalExalted: divineToExalted(rates, unitDivine * stack),
      change7d: line.sparkline?.totalChange
    }
  }

  private async priceUniqueFromNinja(
    item: ParsedItem,
    rates: CurrencyRates,
    base: PriceResult,
    league: string
  ): Promise<PriceResult | undefined> {
    const type = uniqueOverviewTypeFor(item.itemClass)
    if (!type) return undefined
    const overview = await this.deps.ninja.getItems(league, type)
    const line = findUniqueLine(item, overview.value.lines)
    if (!line) return undefined

    // primaryValue do item overview está na moeda primária da liga (Divine).
    const notes = [...base.notes]
    if ((line.listingCount ?? 0) < LOW_LISTINGS)
      notes.push(`Poucos anúncios (${line.listingCount ?? 0}): preço pouco confiável.`)
    if (!item.name) notes.push('Único não identificado: preço do único que usa esta base.')
    notes.push('Preço médio do poe.ninja; o valor real depende das rolagens do item.')
    return {
      ...base,
      notes,
      source: 'ninja-unique',
      unitDivine: line.primaryValue,
      unitExalted: divineToExalted(rates, line.primaryValue),
      listingCount: line.listingCount,
      change7d: line.sparkLine?.totalChange
    }
  }

  private async priceFromTrade(
    item: ParsedItem,
    rates: CurrencyRates,
    base: PriceResult,
    league: string,
    level: SearchLevel,
    choices?: FilterChoice[]
  ): Promise<PriceResult> {
    const resolved = await this.withResolvedBase(item)
    const opts = this.deps.getQueryOptions()
    const ladder: BuiltQuery[] =
      resolved.rarity === 'Rare' || (resolved.rarity === 'Magic' && resolved.explicits.length > 0)
        ? buildRareQueryLadder(resolved, await this.getStatIndex(), opts)
        : [buildTypeQuery(resolved, opts)]

    // Uma busca só: a cota do trade é por IP e acaba rápido.
    const auto = ladder.find((l) => l.relaxLevel === level) ?? ladder[0]!
    const searchLevel = ladder.length > 1 && !choices ? auto.relaxLevel : undefined
    const autoFilters = editableFilters(resolved, auto, levelPercent(level, opts.minValuePercent))
    const editable = choices ? applyChoices(autoFilters, choices) : autoFilters
    const built = choices ? buildCustomQuery(auto, editable) : auto
    const search = await this.deps.trade.search(league, built.query, INTERACTIVE)
    const listings =
      search.result.length > 0
        ? await this.deps.trade.fetchListings(search.result.slice(0, 10), search.id, INTERACTIVE)
        : []
    const summary = summarizeListings(listings, rates)

    const notes = [...base.notes]
    if (search.total > 0 && built.relaxNote) notes.push(built.relaxNote)
    if (search.total === 0)
      notes.push(
        choices
          ? 'Nenhum anúncio com todos esses filtros. Desmarque algum ou diminua os valores.'
          : searchLevel === undefined
            ? 'Nenhum anúncio encontrado com esses filtros.'
            : searchLevel === 2
              ? 'Nenhum anúncio encontrado, nem com a busca mais aberta. Pode ser um item raro de verdade: abra no trade e tire filtros à mão.'
              : 'Nenhum anúncio encontrado. Clique em "Mais aberto" para aceitar itens menos parecidos.'
      )
    else if (search.total < LOW_LISTINGS) notes.push(`Só ${search.total} anúncio(s): preço pouco confiável.`)
    if (summary.unknownCurrencies.length > 0) {
      notes.push(`Anúncios em currency sem cotação foram ignorados: ${summary.unknownCurrencies.join(', ')}.`)
    }
    notes.push('Preços pedidos pelos vendedores, não preços de venda confirmados.')

    return {
      ...base,
      notes,
      source: 'trade',
      searchLevel,
      editable,
      custom: choices ? true : undefined,
      listings: summary.shown,
      medianDivine: summary.medianDivine,
      medianExalted:
        summary.medianDivine === undefined ? undefined : divineToExalted(rates, summary.medianDivine),
      unitDivine: summary.shown[0]?.divine,
      unitExalted: summary.shown[0]?.exalted,
      totalListings: search.total,
      tradeUrl: TradeClient.searchUrl(league, search.id),
      filters: built.filters.map((f) => ({ label: f.label, min: f.min })),
      ignoredMods: built.ignoredMods,
      queryDescription: built.description,
      tradeQuery: built.query as unknown as Record<string, unknown>
    }
  }

  private async getStatIndex(): Promise<StatIndex> {
    if (!this.statIndex) this.statIndex = new StatIndex((await this.deps.trade.getStats()).value)
    return this.statIndex
  }

  /** Itens mágicos: descobre a base real ("Hale Ruby Ring of X" -> "Ruby Ring"). */
  private async withResolvedBase(item: ParsedItem): Promise<ParsedItem> {
    if (item.rarity !== 'Magic') return item
    if (!this.knownBases) {
      const groups = (await this.deps.trade.getItems()).value
      this.knownBases = [
        ...new Set(groups.flatMap((g) => g.entries.filter((e) => !e.flags?.unique).map((e) => e.type)))
      ]
    }
    const baseType = resolveMagicBase(item.typeLine, this.knownBases)
    return baseType ? { ...item, baseType } : item
  }
}
