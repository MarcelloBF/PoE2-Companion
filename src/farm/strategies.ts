/**
 * Estratégias de farm (strategies.json, editável pelo app ou à mão).
 *
 * Regra 7: nenhuma estratégia "inventada" no código. O app começa só com 2 exemplos
 * genéricos marcados como "exemplo — edite para a liga atual"; os valores mostrados
 * são sempre calculados com os preços atuais e com o histórico real das sessões.
 */
import type { FarmStrategy, PricedCost, StrategyCard, StrategyCost } from '../shared/farm'
import type { PriceIndex } from './market'

export const EXAMPLE_TAG = 'exemplo — edite para a liga atual'

export const DEFAULT_STRATEGIES: FarmStrategy[] = [
  {
    id: 'exemplo-breach',
    name: 'Exemplo: mapas com Breach',
    mechanic: 'Breach',
    description: `${EXAMPLE_TAG}. Mapas com a mecânica de Breach ativa na árvore do Atlas.`,
    costs: [{ name: 'Waystone', quantity: 1 }],
    expectedDrops: ['Breach Splinter', 'Catalysts'],
    requirements: '',
    notes: 'Preencha o custo da waystone (preço manual) e os itens que você usa por mapa.',
    example: true
  },
  {
    id: 'exemplo-ritual',
    name: 'Exemplo: mapas com Ritual',
    mechanic: 'Ritual',
    description: `${EXAMPLE_TAG}. Mapas com Ritual para juntar tributo e comprar Omens.`,
    costs: [{ name: 'Waystone', quantity: 1 }],
    expectedDrops: ['Omens'],
    requirements: '',
    notes: 'Preencha o custo da waystone (preço manual) e os itens que você usa por mapa.',
    example: true
  }
]

/** Modelo vazio para "nova estratégia". */
export function emptyStrategy(): FarmStrategy {
  return {
    id: '',
    name: '',
    mechanic: '',
    description: '',
    costs: [{ name: 'Waystone', quantity: 1 }],
    expectedDrops: [],
    requirements: '',
    notes: ''
  }
}

export function slugify(text: string): string {
  return (
    text
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40) || 'estrategia'
  )
}

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
const num = (v: unknown) => {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v.replace(',', '.')) : NaN
  return Number.isFinite(n) ? n : undefined
}

/** Valida e limpa a lista (arquivo editado à mão ou vindo da tela). IDs ficam únicos. */
export function normalizeStrategies(input: unknown): FarmStrategy[] {
  if (!Array.isArray(input)) return []
  const ids = new Set<string>()
  const out: FarmStrategy[] = []
  for (const raw of input) {
    if (!raw || typeof raw !== 'object') continue
    const r = raw as Record<string, unknown>
    const name = str(r['name'])
    if (!name) continue
    let id = str(r['id']) ? slugify(str(r['id'])) : slugify(name)
    for (let i = 2; ids.has(id); i++) id = `${slugify(name)}-${i}`
    ids.add(id)
    const costs: StrategyCost[] = []
    for (const c of Array.isArray(r['costs']) ? r['costs'] : []) {
      if (!c || typeof c !== 'object') continue
      const cc = c as Record<string, unknown>
      const cname = str(cc['name'])
      if (!cname) continue
      const cost: StrategyCost = { name: cname, quantity: Math.max(0, num(cc['quantity']) ?? 1) }
      const manual = num(cc['manualPriceExalted'])
      if (manual !== undefined && manual >= 0) cost.manualPriceExalted = manual
      costs.push(cost)
    }
    const s: FarmStrategy = {
      id,
      name,
      mechanic: str(r['mechanic']),
      description: str(r['description']),
      costs,
      expectedDrops: (Array.isArray(r['expectedDrops']) ? r['expectedDrops'] : []).map(str).filter(Boolean),
      requirements: str(r['requirements']),
      notes: str(r['notes'])
    }
    if (r['example'] === true) s.example = true
    out.push(s)
  }
  return out
}

/** Custo por mapa com os preços atuais (poe.ninja) ou o preço manual. */
export function priceStrategy(strategy: FarmStrategy, prices: PriceIndex): StrategyCard {
  const costs: PricedCost[] = []
  const unpriced: string[] = []
  let total = 0
  for (const c of strategy.costs) {
    let unit: number | undefined
    let source: PricedCost['source'] = 'none'
    if (c.manualPriceExalted !== undefined && prices.exaltedPerDivine) {
      unit = c.manualPriceExalted / prices.exaltedPerDivine
      source = 'manual'
    } else {
      unit = prices.divine(c.name)
      if (unit !== undefined) source = 'ninja'
    }
    if (unit === undefined) {
      unpriced.push(c.name)
      costs.push({ ...c, source })
      continue
    }
    const t = unit * c.quantity
    total += t
    costs.push({ ...c, unitDivine: unit, totalDivine: t, source })
  }
  return {
    strategy,
    costs,
    costPerMapDivine: total,
    costPerMapExalted: prices.toExalted(total),
    unpriced
  }
}

// Vive em shared/ porque a interface também usa.
export { strategyFromIdea } from '../shared/farmIdeas'
