/**
 * Monta a busca no trade para um item (raros e itens sem preço no poe.ninja).
 *
 * Decisões:
 *  - Resistências viram filtros "pseudo" de total (ex.: "+#% total to Fire
 *    Resistance"). Assim um anel com "+30% fogo" e outro com "+15% a todas" +
 *    "+15% fogo" contam igual, que é o que importa na prática.
 *  - O valor mínimo de cada mod é uma porcentagem do valor atual (padrão 85%,
 *    configurável): procura itens "parecidos ou melhores", não idênticos.
 *  - Armaduras e armas filtram pela base exata (a defesa/dano dependem dela).
 *    Joias e acessórios filtram só pela categoria.
 *  - Mods de runa não entram: runas são trocáveis e não definem o valor do item.
 *  - Mods sem correspondência no trade são listados como "ignorados", para o
 *    usuário saber que a busca não considerou aquilo.
 */
import type { SearchLevel } from '../shared/price'
import type { ItemMod, ParsedItem } from '../parser/types'
import type { TradeStatus } from '../shared/settings'
import type { TradeQuery, TradeStatFilter } from './trade'
import type { StatIndex } from './tradeStats'

export interface RareQueryOptions {
  /** Porcentagem do valor atual usada como mínimo (0-100). */
  minValuePercent: number
  status: TradeStatus
}

export const DEFAULT_QUERY_OPTIONS: RareQueryOptions = { minValuePercent: 85, status: 'available' }

export interface QueryFilterInfo {
  /** Texto mostrado ao usuário ("Resistência a fogo total ≥ 36"). */
  label: string
  /** O mesmo, sem o mínimo ("Resistência a fogo total"), para a lista editável. */
  name: string
  /** Valor do seu item. */
  value?: number
  statId: string
  min?: number
  /** Mods do item que este filtro cobre. */
  fromMods: string[]
}

export interface BuiltQuery {
  query: TradeQuery
  /** Base do item (para o filtro "Mesma base"). */
  baseType: string
  filters: QueryFilterInfo[]
  /** Mods que não puderam virar filtro. */
  ignoredMods: string[]
  description: string
  /** 0 = mais exata; 1 = meio-termo (padrão do price check); 2 = mais aberta. */
  relaxLevel?: SearchLevel
  /** Explicação curta do que a busca aceitou a menos (níveis 1 e 2). */
  relaxNote?: string
}

/** Categoria do trade a partir do "Item Class" do jogo. */
const CATEGORY_BY_CLASS: Record<string, string> = {
  Rings: 'accessory.ring',
  Amulets: 'accessory.amulet',
  Belts: 'accessory.belt',
  Helmets: 'armour.helmet',
  'Body Armours': 'armour.chest',
  Gloves: 'armour.gloves',
  Boots: 'armour.boots',
  Quivers: 'armour.quiver',
  Shields: 'armour.shield',
  Bucklers: 'armour.buckler',
  Foci: 'armour.focus',
  Claws: 'weapon.claw',
  Daggers: 'weapon.dagger',
  'One Hand Swords': 'weapon.onesword',
  'One Hand Axes': 'weapon.oneaxe',
  'One Hand Maces': 'weapon.onemace',
  Spears: 'weapon.spear',
  Flails: 'weapon.flail',
  'Two Hand Swords': 'weapon.twosword',
  'Two Hand Axes': 'weapon.twoaxe',
  'Two Hand Maces': 'weapon.twomace',
  Quarterstaves: 'weapon.warstaff',
  Talismans: 'weapon.talisman',
  Bows: 'weapon.bow',
  Crossbows: 'weapon.crossbow',
  Wands: 'weapon.wand',
  Sceptres: 'weapon.sceptre',
  Staves: 'weapon.staff',
  Jewels: 'jewel',
  'Life Flasks': 'flask.life',
  'Mana Flasks': 'flask.mana',
  Charms: 'flask.charm',
  Waystones: 'map.waystone',
  Tablet: 'map.tablet',
  Relics: 'sanctum.relic',
  'Skill Gems': 'gem.activegem',
  'Support Gems': 'gem.supportgem'
}

export function tradeCategoryFor(itemClass: string): string | undefined {
  return CATEGORY_BY_CLASS[itemClass]
}

const ELEMENTS = ['Fire', 'Cold', 'Lightning', 'Chaos'] as const
type Element = (typeof ELEMENTS)[number]

const PT_ELEMENT: Record<Element, string> = {
  Fire: 'fogo',
  Cold: 'frio',
  Lightning: 'raio',
  Chaos: 'caos'
}

/**
 * Quanto um mod contribui para cada resistência.
 * Reconhece: "#% to Fire Resistance", "#% to all Elemental Resistances",
 * "#% to Fire and Cold Resistances".
 */
export function resistanceContribution(
  mod: Pick<ItemMod, 'template' | 'values'>
): Partial<Record<Element, number>> {
  const v = mod.values[0]
  if (v === undefined) return {}
  const t = mod.template
  if (t === '#% to all Elemental Resistances') return { Fire: v, Cold: v, Lightning: v }
  const single = /^#% to (Fire|Cold|Lightning|Chaos) Resistance$/.exec(t)
  if (single) return { [single[1] as Element]: v }
  const dual = /^#% to (Fire|Cold|Lightning) and (Fire|Cold|Lightning) Resistances$/.exec(t)
  if (dual) return { [dual[1] as Element]: v, [dual[2] as Element]: v }
  return {}
}

function isWeaponOrArmour(itemClass: string): boolean {
  const cat = tradeCategoryFor(itemClass)
  return !!cat && (cat.startsWith('weapon.') || cat.startsWith('armour.'))
}

export function buildRareQuery(item: ParsedItem, stats: StatIndex, opts: RareQueryOptions): BuiltQuery {
  const pct = Math.min(100, Math.max(0, opts.minValuePercent)) / 100
  const filters: QueryFilterInfo[] = []
  const ignoredMods: string[] = []
  const preferLocal = isWeaponOrArmour(item.itemClass)

  // 1) Somar resistências (incluindo implicits e runas, como faz o pseudo do trade).
  const totals: Partial<Record<Element, number>> = {}
  const resSources: Partial<Record<Element, string[]>> = {}
  const consumed = new Set<ItemMod>()
  for (const mod of [...item.implicits, ...item.explicits, ...item.runeMods]) {
    const contrib = resistanceContribution(mod)
    const elements = Object.keys(contrib) as Element[]
    if (elements.length === 0) continue
    consumed.add(mod)
    for (const el of elements) {
      totals[el] = (totals[el] ?? 0) + contrib[el]!
      ;(resSources[el] ??= []).push(mod.text)
    }
  }
  for (const el of ELEMENTS) {
    const total = totals[el]
    if (!total || total <= 0) continue
    const statId = stats.lookup('pseudo', `#% total to ${el} Resistance`)
    if (!statId) continue
    const min = Math.floor(total * pct)
    filters.push({
      label: `Resistência a ${PT_ELEMENT[el]} total ≥ ${min}%`,
      name: `Resistência a ${PT_ELEMENT[el]} total`,
      value: total,
      statId,
      min,
      fromMods: resSources[el]!
    })
  }

  // 2) Demais mods (implicits e explicits; runas ficam de fora).
  for (const mod of [...item.implicits, ...item.explicits]) {
    if (consumed.has(mod)) continue
    const statId = stats.findForMod(mod, { preferLocal })
    if (!statId) {
      ignoredMods.push(mod.text)
      continue
    }
    const min = minFor(mod, pct)
    filters.push({
      label: min === undefined ? mod.text : `${mod.text} (mín. ${min})`,
      name: mod.text,
      value: modValue(mod),
      statId,
      min,
      fromMods: [mod.text]
    })
  }

  // 3) Tipo/categoria do item.
  const category = tradeCategoryFor(item.itemClass)
  const typeFilters: Record<string, unknown> = { rarity: { option: 'nonunique' } }
  if (category) typeFilters['category'] = { option: category }

  const query: TradeQuery = {
    query: {
      status: { option: opts.status },
      stats: [{ type: 'and', filters: filters.map(toStatFilter) }],
      filters: { type_filters: { filters: typeFilters } }
    },
    sort: { price: 'asc' }
  }
  if (preferLocal && item.baseType) query.query.type = item.baseType

  const where = preferLocal ? item.baseType : (category ?? item.itemClass)
  return {
    query,
    baseType: item.baseType,
    filters,
    ignoredMods,
    description: `${where} com ${filters.length} filtro(s), mínimo ${Math.round(pct * 100)}% dos valores atuais`
  }
}

/**
 * Mínimo do filtro: porcentagem do valor do mod. Para mods com dois números
 * ("Adds # to # Fire Damage") o trade compara a média dos dois.
 * Valores negativos (ex.: "-# seconds to Cooldown") ficam sem mínimo.
 */
function minFor(mod: ItemMod, pct: number): number | undefined {
  const base = modValue(mod)
  if (base === undefined) return undefined
  const min = base * pct
  return Number.isInteger(base) ? Math.floor(min) : Math.floor(min * 100) / 100
}

function modValue(mod: ItemMod): number | undefined {
  if (mod.values.length === 0) return undefined
  const base = mod.values.length >= 2 ? (mod.values[0]! + mod.values[1]!) / 2 : mod.values[0]!
  return base > 0 ? base : undefined
}

function toStatFilter(f: QueryFilterInfo): TradeStatFilter {
  return f.min === undefined ? { id: f.statId } : { id: f.statId, value: { min: f.min } }
}

/** Busca simples por tipo (gemas, waystones, únicos sem preço no poe.ninja, itens normais). */
export function buildTypeQuery(item: ParsedItem, opts: RareQueryOptions): BuiltQuery {
  const query: TradeQuery = {
    query: { status: { option: opts.status }, filters: {} },
    sort: { price: 'asc' }
  }
  const parts: string[] = []
  const filters = query.query.filters!

  if (item.rarity === 'Unique' && item.name) {
    query.query.name = item.name
    query.query.type = item.baseType
    filters['type_filters'] = { filters: { rarity: { option: 'unique' } } }
    parts.push(`${item.name} (${item.baseType})`)
  } else {
    query.query.type = item.baseType
    parts.push(item.baseType)
  }

  if (item.gemLevel !== undefined) {
    filters['misc_filters'] = { filters: { gem_level: { min: item.gemLevel } } }
    parts.push(`nível ≥ ${item.gemLevel}`)
  }
  if (item.waystoneTier !== undefined) {
    delete query.query.type
    filters['type_filters'] = { filters: { category: { option: 'map.waystone' } } }
    filters['map_filters'] = { filters: { map_tier: { min: item.waystoneTier, max: item.waystoneTier } } }
    parts.push(`tier ${item.waystoneTier}`)
  }
  if (item.corrupted && item.rarity === 'Gem') {
    const misc = (filters['misc_filters'] ??= { filters: {} })
    misc.filters['corrupted'] = { option: 'true' }
  }

  return { query, baseType: item.baseType, filters: [], ignoredMods: [], description: parts.join(', ') }
}

/** Porcentagem mínima dos valores em cada nível de busca. */
export function levelPercent(level: SearchLevel, minValuePercent: number): number {
  const user = Math.min(100, Math.max(0, minValuePercent))
  return level === 0 ? user : Math.min(user, level === 1 ? 80 : 60)
}

/**
 * Níveis de busca para raros, do mais exato ao mais aberto. O price check faz UMA busca, no
 * nível 1; os botões "Mais exato" e "Mais aberto" trocam de nível (1 busca por clique).
 *
 *  0. Valores configurados (padrão 85%). Arma/armadura: mesma base, pode faltar 1 mod.
 *     Joias e acessórios: todos os mods.
 *  1. Valores ≥ 80%; pode faltar 1 mod (se tiver 4 ou mais); qualquer base da categoria.
 *  2. Valores ≥ 60%; precisa de ~60% dos mods; qualquer base da categoria.
 *
 * Calibrado ao vivo (dez/2026): aceitar faltar 2 mods já no nível 1 achava 10.000+ anúncios
 * de 1 Exalted, e item bom parecia lixo.
 *
 * Usa grupo "count" do trade: cada filtro tem seu mínimo, e o item precisa cumprir
 * pelo menos N deles. Pedir TODOS os mods quase nunca acha nada.
 */
export function buildRareQueryLadder(
  item: ParsedItem,
  stats: StatIndex,
  opts: RareQueryOptions
): BuiltQuery[] {
  const pct = (level: SearchLevel) => levelPercent(level, opts.minValuePercent)
  const allButOne = (n: number) => (n >= 4 ? n - 1 : n)
  const levels = [
    { pct: pct(0), need: (n: number, sameBase: boolean) => (sameBase ? allButOne(n) : n), keepBase: true },
    { pct: pct(1), need: allButOne, keepBase: false },
    { pct: pct(2), need: (n: number) => Math.ceil(n * 0.6), keepBase: false }
  ]
  const ladder: BuiltQuery[] = []
  levels.forEach((lv, i) => {
    const built = buildRareQuery(item, stats, { ...opts, minValuePercent: lv.pct })
    const n = built.filters.length
    if (n === 0) {
      if (i === 0) ladder.push({ ...built, relaxLevel: 0 })
      return
    }
    const need = Math.max(1, Math.min(n, lv.need(n, !!built.query.query.type)))
    built.query.query.stats = [
      { type: 'count', filters: built.filters.map(toStatFilter), value: { min: need } }
    ]
    let where = built.description.split(' com ')[0]
    if (!lv.keepBase && built.query.query.type) {
      delete built.query.query.type
      where = tradeCategoryFor(item.itemClass) ?? item.itemClass
    }
    const missing = n - need
    built.description = `${where}: pelo menos ${need} de ${n} mods, com ${lv.pct}% ou mais dos valores atuais`
    built.relaxLevel = i as SearchLevel
    if (i > 0)
      built.relaxNote =
        `A busca aceita itens ${missing > 0 ? `sem ${missing} dos ${n} mods e ` : ''}com valores a partir de ${lv.pct}%` +
        `${lv.keepBase ? '' : ', em qualquer base'}. O seu item pode valer mais que estes anúncios.`
    ladder.push(built)
  })
  return ladder
}
