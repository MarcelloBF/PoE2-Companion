/**
 * Wishlist: buscas salvas que o usuário manda refazer quando quiser (sem polling).
 * Aqui só a parte pura: montar a busca e decidir o que está abaixo do preço.
 */
import { toDivine, type CurrencyRates } from '../services/currencyRates'
import type { WishCurrency, WishlistCheck, WishlistEntry, WishlistListing } from '../shared/extras'

export function buildNameQuery(
  input: { name?: string; type?: string },
  status: string
): Record<string, unknown> {
  const query: Record<string, unknown> = { status: { option: status } }
  if (input.name?.trim()) query['name'] = input.name.trim()
  if (input.type?.trim()) query['type'] = input.type.trim()
  return { query, sort: { price: 'asc' } }
}

export function maxPriceDivine(
  price: { amount: number; currency: WishCurrency },
  rates: CurrencyRates
): number | undefined {
  return toDivine(rates, price.amount, price.currency)
}

export function evaluateWish(
  entry: WishlistEntry,
  rates: CurrencyRates,
  found: { league: string; total: number; listings: WishlistListing[]; checkedAt: number; tradeUrl?: string }
): WishlistCheck {
  const maxDivine = maxPriceDivine(entry.maxPrice, rates)
  const known = found.listings.filter((l) => l.divine !== undefined).sort((a, b) => a.divine! - b.divine!)
  const eps = 1e-9
  const hits = maxDivine === undefined ? [] : known.filter((l) => l.divine! <= maxDivine + eps)
  const notes: string[] = []
  const unknown = [...new Set(found.listings.filter((l) => l.divine === undefined).map((l) => l.currency))]
  if (unknown.length) notes.push(`Anúncios em currency sem cotação foram ignorados: ${unknown.join(', ')}.`)
  if (maxDivine === undefined) notes.push('Sem cotação para a currency do preço máximo.')
  else if (hits.length === 0)
    notes.push(
      `Nenhum anúncio até ${entry.maxPrice.amount} ${entry.maxPrice.currency} entre os mais baratos.`
    )
  notes.push('Preços pedidos pelos vendedores. A compra é sempre feita por você no jogo.')
  return {
    checkedAt: found.checkedAt,
    league: found.league,
    total: found.total,
    maxDivine,
    hits,
    cheapest: known[0],
    tradeUrl: found.tradeUrl,
    notes
  }
}
