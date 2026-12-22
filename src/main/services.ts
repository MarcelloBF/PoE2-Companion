/**
 * Cria e liga todos os serviços (banco, cache, HTTP, poe.ninja, trade, price check).
 * Fica separado do index.ts para que o arquivo de entrada só cuide de janelas e eventos.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseItem } from '../parser/itemParser'
import { ItemParseError } from '../parser/types'
import { Cache } from '../services/cache'
import { openDatabase, type Database } from '../services/db'
import { HttpClient } from '../services/http'
import { PoeNinjaClient } from '../services/poeNinja'
import { PriceChecker } from '../services/priceCheck'
import { RateLimiter, RateLimitedError } from '../services/rateLimiter'
import { TradeClient } from '../services/trade'
import type { LeagueOption, OverlayState } from '../shared/ipc'
import { DEFAULT_SEARCH_LEVEL, type FilterChoice, type PriceResult, type SearchLevel } from '../shared/price'
import type { SettingsStore } from './settingsStore'

export interface AppServices {
  db: Database
  ninja: PoeNinjaClient
  trade: TradeClient
  priceChecker: PriceChecker
  getLeagues(): Promise<LeagueOption[]>
  /** Resolve a liga em uso: a configurada ou, se vazia, a primeira do poe.ninja (liga atual). */
  resolveLeague(): Promise<string>
  /** Define a liga usada pelo priceChecker (chamado antes de checagens fora do runPriceCheck). */
  setLeague(league: string): void
  http: HttpClient
  /** `level`: nível da busca de raros (padrão: meio-termo). `choices`: filtros do usuário. */
  runPriceCheck(text: string, level?: SearchLevel, choices?: FilterChoice[]): Promise<OverlayState>
}

export function createServices(opts: {
  dataPath: string
  appVersion: string
  settings: SettingsStore
  /** Chamado quando o trade pede para esperar (rate limit). */
  onRateLimitWait: (seconds: number) => void
}): AppServices {
  const db = openDatabase(join(opts.dataPath, 'poe2-companion.sqlite'))
  const cache = new Cache(db)
  const http = new HttpClient({ appVersion: opts.appVersion, getContact: () => opts.settings.get().contact })
  // A contagem de buscas fica salva em disco: um reinício do app não pode "esquecer" as
  // buscas feitas (senão ele achava que todas foram agora e esperava 5 min à toa).
  const limitFile = join(opts.dataPath, 'trade-limit.json')
  let saveTimer: ReturnType<typeof setTimeout> | undefined
  const limiter: RateLimiter = new RateLimiter({
    onWait: (_policy, ms) => opts.onRateLimitWait(Math.ceil(ms / 1000)),
    onChange: () => {
      if (saveTimer) return
      saveTimer = setTimeout(() => {
        saveTimer = undefined
        try {
          writeFileSync(limitFile, JSON.stringify(limiter.snapshot()))
        } catch {
          // só ajuda; não atrapalha a busca
        }
      }, 300)
    }
  })
  try {
    if (existsSync(limitFile)) limiter.restore(JSON.parse(readFileSync(limitFile, 'utf8')))
  } catch {
    // arquivo estragado: começa do zero (as regras da GGG chegam na próxima resposta)
  }
  const ninja = new PoeNinjaClient(http, cache, () => opts.settings.get().ninjaCacheMinutes * 60_000)
  const trade = new TradeClient(http, cache, limiter)

  let resolvedLeague = ''
  const priceChecker = new PriceChecker({
    ninja,
    trade,
    getLeague: () => resolvedLeague,
    getQueryOptions: () => ({
      minValuePercent: opts.settings.get().minValuePercent,
      status: opts.settings.get().tradeStatus
    })
  })

  async function getLeagues(): Promise<LeagueOption[]> {
    const res = await ninja.getLeagues()
    return res.value.map((l) => ({ id: l.id, name: l.name }))
  }

  async function resolveLeague(): Promise<string> {
    const configured = opts.settings.get().league
    if (configured) return configured
    const leagues = await getLeagues()
    const first = leagues[0]?.id
    if (!first) throw new Error('Não foi possível obter a lista de ligas do poe.ninja.')
    return first
  }

  const insertHistory = db.prepare(
    `INSERT INTO price_history (checked_at, league, item_name, base_type, rarity, source, value_divine, value_exalted, details_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )

  const historyValues = (price: PriceResult): [number | null, number | null, string] => [
    price.medianDivine ?? price.unitDivine ?? null,
    price.medianExalted ?? price.unitExalted ?? null,
    JSON.stringify({ tradeUrl: price.tradeUrl, totalListings: price.totalListings })
  ]

  function recordHistory(item: ReturnType<typeof parseItem>, price: PriceResult): number {
    const res = insertHistory.run(
      price.pricedAt,
      price.league,
      item.name ?? item.typeLine,
      item.baseType,
      item.rarity,
      price.source,
      ...historyValues(price)
    )
    return Number(res.lastInsertRowid)
  }

  const updateHistory = db.prepare(
    `UPDATE price_history SET value_divine = ?, value_exalted = ?, details_json = ? WHERE id = ?`
  )

  /**
   * Abrir ou apertar a busca é a mesma consulta, não outra: atualiza a linha do histórico
   * em vez de repetir o item (e só se a nova busca achou preço).
   */
  function saveHistory(item: ReturnType<typeof parseItem>, price: PriceResult, rowKey: string): void {
    const row = historyRow.get(rowKey)
    const values = historyValues(price)
    if (row !== undefined) {
      if (values[0] !== null) updateHistory.run(...values, row)
      return
    }
    historyRow.set(rowKey, recordHistory(item, price))
  }

  const RECENT_TTL_MS = 10 * 60_000
  const recent = new Map<string, { at: number; price: PriceResult }>()
  const historyRow = new Map<string, number>()
  const quota = () => limiter.quota('trade-search')

  async function runPriceCheck(
    text: string,
    level: SearchLevel = DEFAULT_SEARCH_LEVEL,
    choices?: FilterChoice[]
  ): Promise<OverlayState> {
    let item
    try {
      item = parseItem(text)
    } catch (err) {
      const message = err instanceof ItemParseError ? err.message : 'Não consegui ler o texto do item.'
      return { status: 'error', message }
    }
    try {
      resolvedLeague = await resolveLeague()
      // Mesmo item, liga e filtros em até 10 min: mostra o resultado guardado e não gasta busca.
      const s = opts.settings.get()
      const itemKey = `${resolvedLeague}|${text.trim()}`
      const key = `${level}|${choices ? JSON.stringify(choices) : ''}|${s.tradeStatus}|${s.minValuePercent}|${itemKey}`
      const hit = recent.get(key)
      if (hit && Date.now() - hit.at < RECENT_TTL_MS) {
        const cachedAgoSec = Math.round((Date.now() - hit.at) / 1000)
        return { status: 'result', item, text, price: { ...hit.price, cachedAgoSec, tradeQuota: quota() } }
      }
      const price = await priceChecker.check(item, level, choices)
      if (price.source === 'trade') price.tradeQuota = quota()
      if (level === DEFAULT_SEARCH_LEVEL && !choices) historyRow.delete(itemKey)
      if (price.source !== 'none') saveHistory(item, price, itemKey)
      recent.set(key, { at: Date.now(), price })
      for (const [k, v] of recent) if (Date.now() - v.at > RECENT_TTL_MS) recent.delete(k)
      return { status: 'result', item, text, price }
    } catch (err) {
      return { status: 'error', item, message: friendlyError(err) }
    }
  }

  const setLeague = (league: string) => {
    resolvedLeague = league
  }

  return { db, http, ninja, trade, priceChecker, getLeagues, resolveLeague, setLeague, runPriceCheck }
}

export function friendlyError(err: unknown): string {
  if (err instanceof RateLimitedError) {
    const s = Math.ceil(err.waitMs / 1000)
    const time = s >= 60 ? `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s` : `${s} s`
    return `O trade da GGG só deixa cerca de 30 buscas a cada 5 minutos, e elas acabaram. Libera em ${time}. Currency, únicos e itens que você já consultou continuam funcionando (não usam busca).`
  }
  const status = (err as { status?: number }).status
  if (status === 429)
    return 'O site de trade pediu para esperar (limite de buscas). Tente de novo em alguns segundos.'
  if (status === 400) return `A busca foi recusada pelo trade: ${(err as Error).message}`
  if (err instanceof Error && err.name === 'TimeoutError') return 'O servidor demorou demais para responder.'
  if (err instanceof TypeError) return 'Sem conexão com a internet (ou o site está fora do ar).'
  return err instanceof Error ? err.message : String(err)
}
