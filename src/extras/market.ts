/**
 * "Mercado agora": cotações das currencies principais e os itens mais negociados, a partir
 * do exchange do poe.ninja (que já está em cache). O volume é o que o poe.ninja informa como
 * negociado; não é uma contagem de compras.
 */
import { CATEGORY_LABELS } from '../farm/market'
import { buildRates } from '../services/currencyRates'
import type { ExchangeOverview } from '../services/poeNinja'
import type { MarketRate, TradedItem } from '../shared/market'

/** Currencies mostradas na faixa de cotações, nesta ordem (as que existirem). */
const KEY_CURRENCIES = ['divine', 'chaos', 'exalted', 'annul', 'vaal', 'regal', 'alch', 'mirror']

function imageMap(o: ExchangeOverview): Map<string, { name: string; image?: string }> {
  const m = new Map<string, { name: string; image?: string }>()
  for (const i of [...(o.core.items ?? []), ...(o.items ?? [])])
    m.set(i.id, { name: i.name, ...(i.image ? { image: i.image } : {}) })
  return m
}

export function buildMarketRates(currency: ExchangeOverview): MarketRate[] {
  const rates = buildRates(currency)
  const info = imageMap(currency)
  const change = new Map(currency.lines.map((l) => [l.id, l.sparkline?.totalChange]))
  const out: MarketRate[] = []
  for (const id of KEY_CURRENCIES) {
    const divine = rates.divinePerUnit.get(id)
    if (divine === undefined || !(divine > 0)) continue
    const i = info.get(id)
    const c = change.get(id)
    out.push({
      id,
      name: i?.name ?? rates.names.get(id) ?? id,
      ...(i?.image ? { image: i.image } : {}),
      divine,
      exalted: divine * rates.exaltedPerDivine,
      perDivine: 1 / divine,
      ...(c !== undefined && id !== 'divine' ? { change7d: c } : {})
    })
  }
  return out
}

export function mostTraded(
  exchanges: Array<{ type: string; overview: ExchangeOverview }>,
  /** Quantos itens de cada categoria (para o filtro por categoria não ficar vazio). */
  perCategory = 15
): TradedItem[] {
  const currency = exchanges.find((e) => e.type === 'Currency')?.overview ?? exchanges[0]?.overview
  if (!currency) return []
  const rates = buildRates(currency)
  const items: TradedItem[] = []
  for (const { type, overview } of exchanges) {
    const info = imageMap(overview)
    const ofType: TradedItem[] = []
    for (const l of overview.lines) {
      const volume = l.volumePrimaryValue ?? 0
      // Divine é a moeda de referência: o volume dele espelha o dos outros pares.
      if (!(volume > 0) || l.id === 'divine' || !(l.primaryValue > 0)) continue
      const i = info.get(l.id)
      ofType.push({
        id: l.id,
        name: i?.name ?? l.id,
        ...(i?.image ? { image: i.image } : {}),
        category: type,
        categoryLabel: CATEGORY_LABELS[type] ?? type,
        divine: l.primaryValue,
        exalted: l.primaryValue * rates.exaltedPerDivine,
        volumeDivine: volume,
        ...(l.sparkline?.totalChange !== undefined ? { change7d: l.sparkline.totalChange } : {})
      })
    }
    items.push(...ofType.sort((a, b) => b.volumeDivine - a.volumeDivine).slice(0, perCategory))
  }
  return items.sort((a, b) => b.volumeDivine - a.volumeDivine)
}
