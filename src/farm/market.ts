/**
 * Mercado agora (poe.ninja): top por categoria, em alta/em queda, resumo por
 * mecânica e avisos de câmbio. Tudo puro: recebe os overviews já baixados (do cache).
 *
 * Mecânica de cada item: vem de um JSON editável (mechanics.json). Primeiro vale
 * o nome do item (trecho do nome), depois a categoria do poe.ninja.
 */
import type { ExchangeOverview, ItemOverview } from '../services/poeNinja'
import type {
  ExchangeOpportunity,
  MarketCategory,
  MarketItem,
  MarketOverview,
  MechanicSummary
} from '../shared/farm'

export interface MechanicRule {
  name: string
  /** Categorias do poe.ninja (Breach, Ritual...). */
  categories: string[]
  /** Trechos do nome do item (sem diferenciar maiúsculas). Vencem a categoria. */
  names: string[]
  /**
   * Trechos do nome dos itens usados para RODAR a mecânica (chaves, Breachstone...).
   * Nas "ideias do mercado" eles aparecem como custo, não como drop.
   */
  entryNames: string[]
}

export interface MechanicsConfig {
  version: 1
  mechanics: MechanicRule[]
}

/** Mapeamento inicial. Editável pelo usuário (arquivo mechanics.json). */
export const DEFAULT_MECHANICS: MechanicsConfig = {
  version: 1,
  mechanics: [
    {
      name: 'Breach',
      categories: ['Breach'],
      names: ['Breach'],
      entryNames: ['Breachstone', 'Breach Splinter', 'Breach Tablet']
    },
    {
      name: 'Ritual',
      categories: ['Ritual'],
      names: ['Omen', 'Ritual Tablet'],
      entryNames: ['Ritual Tablet']
    },
    {
      name: 'Delirium',
      categories: ['Delirium'],
      names: ['Simulacrum', 'Liquid', 'Delirium Tablet'],
      entryNames: ['Simulacrum', 'Delirium Tablet']
    },
    {
      name: 'Expedition',
      categories: ['Expedition'],
      names: ['Flux', 'Logbook', 'Artifact', 'Expedition Tablet'],
      entryNames: ['Expedition Logbook', 'Expedition Tablet']
    },
    {
      name: 'Abyss',
      categories: ['Abyss'],
      names: ['Abyssal', 'Abyss Tablet'],
      entryNames: ['Abyss Tablet']
    },
    { name: 'Verisium', categories: ['Verisium'], names: [], entryNames: [] },
    {
      name: 'Bosses (fragmentos e chaves)',
      categories: [],
      names: ['Reliquary Key', 'Crisis Fragment', 'Audience with the King'],
      entryNames: ['Reliquary Key', 'Crisis Fragment', 'Audience with the King']
    },
    {
      name: 'Trial of Chaos',
      categories: [],
      names: [' Fate', 'Inscribed Ultimatum'],
      entryNames: ['Inscribed Ultimatum']
    },
    { name: 'Essências', categories: ['Essences'], names: [], entryNames: [] },
    { name: 'Runas e Soul Cores', categories: ['Runes', 'SoulCores'], names: [], entryNames: [] }
  ]
}

export const CATEGORY_LABELS: Record<string, string> = {
  Currency: 'Currency',
  Fragments: 'Fragmentos',
  Abyss: 'Abyss',
  UncutGems: 'Gemas não lapidadas',
  LineageSupportGems: 'Gemas de suporte de linhagem',
  Essences: 'Essências',
  SoulCores: 'Soul Cores',
  Idols: 'Ídolos',
  Runes: 'Runas',
  Ritual: 'Ritual (Omens)',
  Expedition: 'Expedition',
  Delirium: 'Delirium',
  Breach: 'Breach',
  Verisium: 'Verisium',
  Forgemarks: 'Forgemarks',
  UniqueWeapons: 'Armas únicas',
  UniqueArmours: 'Armaduras únicas',
  UniqueAccessories: 'Acessórios únicos',
  UniqueFlasks: 'Frascos únicos',
  UniqueCharms: 'Amuletos (charms) únicos',
  UniqueJewels: 'Joias únicas',
  UniqueSanctumRelics: 'Relíquias únicas',
  UniqueTablets: 'Tablets únicos',
  PrecursorTablets: 'Tablets precursores'
}

/** Valida o mechanics.json (arquivo editado à mão). */
export function normalizeMechanics(input: unknown): MechanicsConfig {
  const raw = (input && typeof input === 'object' ? input : {}) as { mechanics?: unknown }
  if (!Array.isArray(raw.mechanics)) return DEFAULT_MECHANICS
  const strs = (v: unknown) =>
    Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.trim() !== '') : []
  const mechanics = raw.mechanics
    .filter((m): m is Record<string, unknown> => !!m && typeof m === 'object')
    .map((m) => ({
      name: typeof m['name'] === 'string' ? m['name'].trim() : '',
      categories: strs(m['categories']),
      names: strs(m['names']),
      // Arquivo antigo, sem a lista: usa a padrão da mecânica de mesmo nome.
      entryNames: Array.isArray(m['entryNames'])
        ? strs(m['entryNames'])
        : (DEFAULT_MECHANICS.mechanics.find((d) => d.name === m['name'])?.entryNames ?? [])
    }))
    .filter((m) => m.name)
  return { version: 1, mechanics }
}

export function mechanicFor(
  item: { name: string; category: string },
  config: MechanicsConfig
): string | undefined {
  const name = item.name.toLowerCase()
  for (const m of config.mechanics) {
    if (m.names.some((n) => name.includes(n.toLowerCase()))) return m.name
  }
  for (const m of config.mechanics) {
    if (m.categories.includes(item.category)) return m.name
  }
  return undefined
}

/** Preço (Divine) por nome, a partir dos overviews do exchange. */
export class PriceIndex {
  private readonly byName = new Map<string, number>()
  readonly exaltedPerDivine?: number

  constructor(exchanges: Array<{ type: string; overview: ExchangeOverview }>) {
    for (const { overview } of exchanges) {
      const names = new Map(overview.items.map((i) => [i.id, i.name]))
      for (const line of overview.lines) {
        const name = names.get(line.id)
        if (name && line.primaryValue > 0) this.byName.set(name.toLowerCase(), line.primaryValue)
      }
      const ex = overview.core?.rates?.['exalted']
      if (ex && !this.exaltedPerDivine) this.exaltedPerDivine = ex
    }
    this.byName.set('divine orb', 1)
    if (this.exaltedPerDivine) this.byName.set('exalted orb', 1 / this.exaltedPerDivine)
  }

  divine(name: string): number | undefined {
    return this.byName.get(name.trim().toLowerCase())
  }

  toExalted(divine: number): number | undefined {
    return this.exaltedPerDivine ? divine * this.exaltedPerDivine : undefined
  }
}

export interface MarketInput {
  exchanges: Array<{ type: string; overview: ExchangeOverview }>
  uniques: Array<{ type: string; overview: ItemOverview }>
  mechanics: MechanicsConfig
  topN?: number
}

export function buildMarket(
  input: MarketInput
): Pick<MarketOverview, 'categories' | 'risers' | 'fallers' | 'mechanics' | 'exaltedPerDivine'> {
  const topN = input.topN ?? 10
  const prices = new PriceIndex(input.exchanges)
  const exalted = (d: number) => prices.toExalted(d)
  const all: MarketItem[] = []
  const categories: MarketCategory[] = []

  for (const { type, overview } of input.exchanges) {
    const meta = new Map(overview.items.map((i) => [i.id, i]))
    const items: MarketItem[] = []
    for (const line of overview.lines) {
      const m = meta.get(line.id)
      if (!m || line.primaryValue <= 0) continue
      const category = m.category ?? type
      items.push({
        id: line.id,
        name: m.name,
        category,
        mechanic: mechanicFor({ name: m.name, category }, input.mechanics),
        valueDivine: line.primaryValue,
        valueExalted: exalted(line.primaryValue),
        change7d: line.sparkline?.totalChange,
        volumeDivine: line.volumePrimaryValue
      })
    }
    pushCategory(type, items)
  }
  for (const { type, overview } of input.uniques) {
    const items: MarketItem[] = overview.lines
      .filter((l) => l.primaryValue > 0)
      .map((l) => ({
        id: `${l.id}`,
        name: l.variant ? `${l.name} (${l.variant})` : l.name,
        category: type,
        mechanic: mechanicFor({ name: l.name, category: type }, input.mechanics),
        valueDivine: l.primaryValue,
        valueExalted: exalted(l.primaryValue),
        change7d: l.sparkLine?.totalChange,
        volumeDivine: undefined,
        listings: l.listingCount
      }))
    pushCategory(type, items)
  }

  function pushCategory(type: string, items: MarketItem[]) {
    items.sort((a, b) => b.valueDivine - a.valueDivine)
    all.push(...items)
    categories.push({ type, label: CATEGORY_LABELS[type] ?? type, top: items.slice(0, topN) })
  }

  // Em alta / em queda: ignora itens quase sem valor e os pouco negociados
  // (um único com 2 anúncios pode "subir 20.000%" sem significar nada).
  const MIN_VALUE_FOR_MOVERS = 0.01
  const MIN_LISTINGS = 10
  const MIN_VOLUME_DIVINE = 1
  const liquid = (i: MarketItem) =>
    i.listings !== undefined
      ? i.listings >= MIN_LISTINGS
      : i.volumeDivine === undefined || i.volumeDivine >= MIN_VOLUME_DIVINE
  const movers = all.filter(
    (i) => i.change7d !== undefined && i.valueDivine >= MIN_VALUE_FOR_MOVERS && liquid(i)
  )
  const risers = movers
    .filter((i) => i.change7d! > 0)
    .sort((a, b) => b.change7d! - a.change7d!)
    .slice(0, topN)
  const fallers = movers
    .filter((i) => i.change7d! < 0)
    .sort((a, b) => a.change7d! - b.change7d!)
    .slice(0, topN)

  const byMechanic = new Map<string, MarketItem[]>()
  for (const item of all) {
    if (!item.mechanic) continue
    const list = byMechanic.get(item.mechanic) ?? []
    list.push(item)
    byMechanic.set(item.mechanic, list)
  }
  const mechanics: MechanicSummary[] = [...byMechanic.entries()].map(([mechanic, items]) => {
    const sorted = [...items].sort((a, b) => b.valueDivine - a.valueDivine)
    const entryNames = (input.mechanics.mechanics.find((m) => m.name === mechanic)?.entryNames ?? []).map(
      (n) => n.toLowerCase()
    )
    const isEntry = (i: MarketItem) => entryNames.some((n) => i.name.toLowerCase().includes(n))
    const best = sorted.slice(0, 5)
    const withChange = items.filter((i) => i.change7d !== undefined)
    const weight = (i: MarketItem) => i.volumeDivine ?? i.valueDivine
    const totalW = withChange.reduce((s, i) => s + weight(i), 0)
    return {
      mechanic,
      items: items.length,
      topValueDivine: best.reduce((s, i) => s + i.valueDivine, 0),
      avgChange7d:
        totalW > 0 ? withChange.reduce((s, i) => s + weight(i) * i.change7d!, 0) / totalW : undefined,
      best,
      entries: sorted.filter(isEntry),
      drops: sorted.filter((i) => !isEntry(i)).slice(0, 10)
    }
  })
  mechanics.sort((a, b) => b.topValueDivine - a.topValueDivine)

  return { categories, risers, fallers, mechanics, exaltedPerDivine: prices.exaltedPerDivine }
}

/**
 * Avisos de câmbio (estimativa; a troca é sempre manual):
 *  - preço de hoje fora da média dos 7 dias (sparkline do poe.ninja);
 *  - par mais negociado (ex.: alch por chaos) diferente do valor cruzado pelos preços em Divine.
 */
export function findOpportunities(
  overview: ExchangeOverview,
  opts: { averageThreshold: number; pairThreshold: number }
): ExchangeOpportunity[] {
  const names = new Map(overview.items.map((i) => [i.id, i.name]))
  const value = new Map(overview.lines.map((l) => [l.id, l.primaryValue]))
  const out: ExchangeOpportunity[] = []
  const pct = (n: number) => `${n >= 0 ? '+' : ''}${n.toFixed(1)}%`
  const num = (n: number) => n.toLocaleString('pt-BR', { maximumSignificantDigits: 4 })
  // Abaixo de 1 Divine, Exalted é mais fácil de ler (0,0010 Divine = 0,34 Exalted).
  const exRate = overview.core?.rates?.exalted
  const money = (divine: number, useExalted: boolean) =>
    useExalted && exRate ? `${num(divine * exRate)} Exalted` : `${num(divine)} Divine`

  for (const line of overview.lines) {
    const name = names.get(line.id) ?? line.id
    if (line.id === 'divine' || line.primaryValue <= 0) continue

    const spark = line.sparkline
    const data = spark?.data.filter((d): d is number => d !== null) ?? []
    if (spark && data.length >= 3) {
      const start = line.primaryValue / (1 + spark.totalChange / 100)
      const avg = data.reduce((s, d) => s + start * (1 + d / 100), 0) / data.length
      const deviation = (line.primaryValue / avg - 1) * 100
      if (Math.abs(deviation) >= opts.averageThreshold) {
        const below = deviation < 0
        out.push({
          itemId: line.id,
          name,
          kind: below ? 'below-average' : 'above-average',
          deviation,
          explanation:
            `Hoje: ${money(line.primaryValue, line.primaryValue < 1)}. ` +
            `Média de 7 dias: ${money(avg, line.primaryValue < 1)} (${pct(deviation)}). ` +
            (below
              ? 'Está mais barato que a média recente: pode valer comprar, se você acha que volta.'
              : 'Está mais caro que a média recente: pode valer vender o que você tem.')
        })
      }
    }

    const pair = line.maxVolumeCurrency
    const rate = line.maxVolumeRate
    const pairValue = pair ? (value.get(pair) ?? (pair === 'divine' ? 1 : undefined)) : undefined
    if (pair && pair !== 'divine' && rate && pairValue && pairValue > 0) {
      const implied = pairValue / line.primaryValue
      const deviation = (rate / implied - 1) * 100
      if (Math.abs(deviation) >= opts.pairThreshold) {
        const pairName = names.get(pair) ?? pair
        out.push({
          itemId: line.id,
          name,
          kind: 'pair-mismatch',
          deviation,
          explanation:
            `No par mais negociado saem ${num(rate)} ${name} por 1 ${pairName}. Pelos preços em Divine ` +
            `(${num(pairValue)} ÷ ${num(line.primaryValue)}) seriam ${num(implied)} (${pct(deviation)}). ` +
            (deviation > 0
              ? `Trocar ${pairName} por ${name} nesse par rende mais que o valor cruzado.`
              : `Trocar ${name} por ${pairName} nesse par rende mais que o valor cruzado.`)
        })
      }
    }
  }
  return out.sort((a, b) => Math.abs(b.deviation) - Math.abs(a.deviation))
}
