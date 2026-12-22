/**
 * Agente de upgrade: acha o item mais barato que resolve uma necessidade sem
 * estragar o resto da build.
 *
 *  1. Avalia os slots onde a necessidade aparece e ordena pelo custo de troca.
 *  2. Monta a busca no trade para o slot de menor custo (ou o escolhido).
 *  3. Sem resultado: relaxa os filtros em etapas e, se acabar, passa ao próximo slot.
 *     Nunca passa do limite de buscas por pedido (regra 2; padrão 3).
 *  4. Pega os 5 mais baratos e avalia cada um (PoB headless ou estimativa).
 *
 * O agente só LÊ o trade. Comprar é sempre com o usuário: a tela mostra o link do
 * site e a mensagem pronta para copiar; o app não envia nada.
 */
import { itemClassForSlot } from '../build/compare'
import { parsePobItem } from '../build/pobItem'
import type { ImportedBuild } from '../build/types'
import type { ItemMod } from '../parser/types'
import { divineToExalted, toDivine, type CurrencyRates } from '../services/currencyRates'
import { TradeClient, type TradeListing, type TradeQuery, type TradeSearchResult } from '../services/trade'
import type { StatIndex } from '../services/tradeStats'
import type { BuildProfile } from '../shared/build'
import { slotLabel } from '../shared/build'
import type { PricedListing } from '../shared/price'
import type { TradeStatus } from '../shared/settings'
import type {
  UpgradeAttempt,
  UpgradeCandidate,
  UpgradeRequest,
  UpgradeResult,
  SlotCandidate
} from '../shared/upgrade'
import { diffItems, estimateStats, listingToPobText, meetsRequirements, pobStatChanges } from './evaluate'
import { NEEDS, needLabel } from './needs'
import { buildUpgradeQuery, relaxPlans, type UpgradePlan } from './query'
import { rankSlots } from './swapCost'

/** Quantos itens mostrar no resultado. */
export const TOP_RESULTS = 5

export interface UpgradeTrade {
  search(league: string, query: TradeQuery): Promise<TradeSearchResult>
  fetchListings(ids: string[], queryId: string): Promise<TradeListing[]>
}

export interface UpgradeSettings {
  maxSearches: number
  keepPercent: number
  status: TradeStatus
}

export interface UpgradeAgentDeps {
  trade: UpgradeTrade
  getStats: () => Promise<StatIndex>
  getRates: () => Promise<CurrencyRates>
  getLeague: () => string
  /** Texto do mod em português. */
  translate: (mod: ItemMod) => string
  settings: () => UpgradeSettings
  /** Troca de item pelo PoB headless (só quando configurado). */
  pobSwap?: (
    slot: string,
    itemText: string
  ) => Promise<{ before: Record<string, number>; after: Record<string, number> }>
  now?: () => number
}

export class UpgradeAgent {
  constructor(private readonly deps: UpgradeAgentDeps) {}

  async run(
    request: UpgradeRequest,
    character: ImportedBuild,
    profile?: BuildProfile
  ): Promise<UpgradeResult> {
    const settings = this.deps.settings()
    const maxSearches = Math.max(1, Math.floor(settings.maxSearches))
    const need = { ...request.need }
    if (need.kind === 'skill-level' && !need.amount) need.amount = 1
    const result: UpgradeResult = {
      request,
      needLabel: needLabel(need),
      slots: [],
      attempts: [],
      searchesUsed: 0,
      maxSearches,
      candidates: [],
      notes: [],
      createdAt: this.deps.now?.() ?? Date.now()
    }
    if (NEEDS[need.kind].needsAmount && !(need.amount && need.amount > 0)) {
      return { ...result, error: 'Informe quanto você precisa (ex.: 23).' }
    }

    result.slots = rankSlots({
      need,
      character,
      profile,
      keepPercent: settings.keepPercent,
      label: this.deps.translate
    })
    let order: SlotCandidate[] = result.slots
    if (request.slot) {
      order = result.slots.filter((s) => s.slot === request.slot)
      if (order.length === 0) {
        return {
          ...result,
          error: `${NEEDS[need.kind].label} não costuma aparecer em ${slotLabel(request.slot)}. Escolha outro slot.`
        }
      }
    }

    const rates = await this.deps.getRates()
    const stats = await this.deps.getStats()
    const league = this.deps.getLeague()
    const budgetExalted = request.budget
      ? request.budget.currency === 'divine'
        ? divineToExalted(rates, request.budget.amount)
        : request.budget.amount
      : undefined

    const plans = order.flatMap((slot) =>
      relaxPlans({
        slot,
        itemClass: itemClassForSlot(slot.slot),
        currentItem: character.slots.find((s) => s.slot === slot.slot)?.item,
        need,
        gainMin: need.kind === 'damage' ? 0 : Math.ceil((need.amount ?? 0) + slot.needOnItem),
        requirements: {
          level: character.level,
          str: character.stats['Str'],
          dex: character.stats['Dex'],
          int: character.stats['Int']
        },
        budgetExalted,
        status: settings.status,
        weights: profile?.weights,
        relaxed: []
      })
    )

    let found: { plan: UpgradePlan; search: TradeSearchResult } | undefined
    const ignored = new Set<string>()
    for (const plan of plans) {
      if (result.searchesUsed >= maxSearches) break
      const built = buildUpgradeQuery(plan, stats)
      built.ignored.forEach((i) => ignored.add(i))
      const search = await this.deps.trade.search(league, built.query)
      result.searchesUsed++
      const attempt: UpgradeAttempt = {
        slot: plan.slot.slot,
        relaxed: plan.relaxed,
        filters: built.filters,
        total: search.total,
        tradeUrl: TradeClient.searchUrl(league, search.id)
      }
      result.attempts.push(attempt)
      result.slot = plan.slot
      if (search.total > 0) {
        found = { plan, search }
        result.tradeUrl = attempt.tradeUrl
        break
      }
    }

    if (ignored.size > 0)
      result.notes.push(`Sem filtro no trade (ficou de fora da busca): ${[...ignored].join(', ')}.`)

    if (!found) {
      const exhausted = result.searchesUsed >= maxSearches && result.searchesUsed < plans.length
      result.notes.push(
        exhausted
          ? `Nada encontrado em ${result.searchesUsed} buscas (limite de ${maxSearches} buscas por pedido). ` +
              'Tente aumentar o orçamento, pedir um valor menor ou escolher outro slot.'
          : 'Nada encontrado, mesmo relaxando todos os filtros. Tente aumentar o orçamento ou pedir um valor menor.'
      )
      return result
    }

    if (found.plan.relaxed.length > 0)
      result.notes.push(`Para achar itens, a busca foi relaxada: ${found.plan.relaxed.join('; ')}.`)

    const listings = await this.deps.trade.fetchListings(found.search.result.slice(0, 10), found.search.id)
    const usable = listings.filter((l) => meetsRequirements(l, found.plan.requirements))
    if (usable.length < listings.length)
      result.notes.push(
        `${listings.length - usable.length} anúncio(s) ignorado(s): pedem mais Força/Destreza/Inteligência do que você tem.`
      )
    const priced = usable
      .map((l) => ({ l, price: priceOf(l, rates) }))
      .filter((x): x is { l: TradeListing; price: PricedListing } => x.price?.divine !== undefined)
      .sort((a, b) => a.price.divine! - b.price.divine!)
      .slice(0, TOP_RESULTS)

    const current = found.plan.currentItem
    for (const { l, price } of priced) {
      result.candidates.push(await this.evaluate(l, price, current, character, found.plan.slot.slot))
    }
    if (result.candidates.some((c) => c.statsSource === 'estimate')) {
      result.notes.push(
        'Ganho de status: estimativa aproximada (soma só os mods planos do item; não considera árvore nem ' +
          'multiplicadores). Configure o Path of Building 2 para o cálculo exato.'
      )
    }
    result.notes.push('Preços pedidos pelos vendedores. A compra é sempre feita por você, no jogo.')
    return result
  }

  private async evaluate(
    listing: TradeListing,
    price: PricedListing,
    current: UpgradePlan['currentItem'],
    character: ImportedBuild,
    slot: string
  ): Promise<UpgradeCandidate> {
    const pobText = listingToPobText(listing)
    const next = parsePobItem(pobText)
    const { gained, lost } = diffItems(current, next, this.deps.translate)
    const candidate: UpgradeCandidate = {
      name: listing.item.name || listing.item.typeLine,
      baseType: listing.item.baseType,
      rarity: listing.item.rarity,
      price,
      mods: [...next.implicits, ...next.explicits, ...next.runeMods].map(this.deps.translate),
      gained,
      lost,
      stats: [],
      statsSource: 'estimate',
      pobText
    }
    if (this.deps.pobSwap) {
      try {
        const swap = await this.deps.pobSwap(slot, pobText)
        candidate.stats = pobStatChanges(swap.before, swap.after)
        candidate.statsSource = 'pob'
        return candidate
      } catch (err) {
        candidate.pobError = (err as Error).message
      }
    }
    candidate.stats = estimateStats(character.stats, current, next)
    return candidate
  }
}

function priceOf(l: TradeListing, rates: CurrencyRates): PricedListing | undefined {
  const p = l.listing.price
  if (!p) return undefined
  const divine = toDivine(rates, p.amount, p.currency)
  return {
    amount: p.amount,
    currency: p.currency,
    currencyName: rates.names.get(p.currency) ?? p.currency,
    divine,
    exalted: divine === undefined ? undefined : divineToExalted(rates, divine),
    indexed: l.listing.indexed,
    whisper: l.listing.whisper
  }
}
