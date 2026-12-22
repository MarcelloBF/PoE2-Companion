/**
 * Pool de mods: o que pode aparecer numa base, com tier, peso estimado e chance,
 * e por que cada mod está bloqueado (grupo, lado cheio, item level, Greater/Perfect, omen).
 *
 * Exato (vem da poe2wiki): quais mods podem aparecer, tiers, grupos, níveis.
 * Estimativa (regra 8): o peso. Padrão = todos iguais; o usuário sobrescreve.
 */
import type {
  Affix,
  CraftBase,
  CraftItem,
  CraftMod,
  CraftRarity,
  CurrencyRulesFile,
  ModOverrides,
  ModsFile
} from '../shared/crafting'
import { DEFAULT_WEIGHT } from '../shared/crafting'

export interface CraftData {
  file: ModsFile
  overrides: ModOverrides
  mod(id: string): CraftMod | undefined
  base(name: string): CraftBase | undefined
  weight(mod: CraftMod): number
  /** Mods da família/lado que podem aparecer na base, do melhor tier (nível mais alto) ao pior. */
  familyTiers(base: CraftBase, family: string, affix: Affix): CraftMod[]
  /** Todos os mods que podem aparecer na base. */
  spawnable(base: CraftBase): CraftMod[]
  /** Tier de cada mod na base (1 = melhor), com cache. */
  tiers(base: CraftBase): Map<string, number>
}

export function canSpawn(mod: CraftMod, base: CraftBase): boolean {
  for (const s of mod.spawn) if (base.tags.includes(s.tag)) return s.weight > 0
  return false
}

export function createCraftData(file: ModsFile, overrides: ModOverrides = { weights: {} }): CraftData {
  const mods = new Map(file.mods.map((m) => [m.id, m]))
  const bases = new Map(file.bases.map((b) => [b.name, b]))
  const spawnCache = new Map<string, CraftMod[]>()
  const tierCache = new Map<string, CraftMod[]>()
  const tierMaps = new Map<string, Map<string, number>>()
  const data: CraftData = {
    file,
    overrides,
    mod: (id) => mods.get(id),
    base: (name) => bases.get(name),
    weight: (m) => overrides.weights[m.id] ?? DEFAULT_WEIGHT,
    spawnable(base) {
      let list = spawnCache.get(base.name)
      if (!list) {
        list = file.mods.filter((m) => canSpawn(m, base))
        spawnCache.set(base.name, list)
      }
      return list
    },
    tiers(base) {
      let map = tierMaps.get(base.name)
      if (!map) {
        map = new Map()
        const byFamily = new Map<string, CraftMod[]>()
        for (const m of data.spawnable(base)) {
          const k = `${m.family}|${m.affix}`
          byFamily.set(k, [...(byFamily.get(k) ?? []), m])
        }
        for (const list of byFamily.values())
          list.sort((a, b) => b.level - a.level).forEach((m, i) => map!.set(m.id, i + 1))
        tierMaps.set(base.name, map)
      }
      return map
    },
    familyTiers(base, family, affix) {
      const key = `${base.name}|${family}|${affix}`
      let list = tierCache.get(key)
      if (!list) {
        list = data
          .spawnable(base)
          .filter((m) => m.family === family && m.affix === affix)
          .sort((a, b) => b.level - a.level)
        tierCache.set(key, list)
      }
      return list
    }
  }
  return data
}

/** Tier do mod na base (1 = melhor). */
export function tierOf(data: CraftData, base: CraftBase, mod: CraftMod): number {
  return data.tiers(base).get(mod.id) ?? 0
}

export function limitsFor(rules: CurrencyRulesFile, rarity: CraftRarity): { prefix: number; suffix: number } {
  return rarity === 'normal' ? { prefix: 0, suffix: 0 } : rules.limits[rarity]
}

export interface PoolEntry {
  mod: CraftMod
  tier: number
  weight: number
  /** Chance de ser o próximo mod (0 se bloqueado). Estimativa. */
  chance: number
  /** Por que não pode aparecer agora. */
  blocked?: string
}

export interface Pool {
  entries: PoolEntry[]
  totalWeight: number
  open: { prefix: number; suffix: number }
}

export interface PoolOptions {
  /** Raridade cujos limites valem (ex.: Regal usa os limites de raro). Padrão: a do item. */
  rarity?: CraftRarity
  /** Nível mínimo dos mods (Greater/Perfect). */
  minModLevel?: number
  /** Omen: só prefixo ou só sufixo. */
  side?: Affix
}

const SIDE_LABEL: Record<Affix, string> = { prefix: 'prefixos', suffix: 'sufixos' }

export function usedSlots(data: CraftData, item: CraftItem): { prefix: number; suffix: number } {
  const used = { prefix: 0, suffix: 0 }
  for (const m of item.mods) {
    const mod = data.mod(m.modId)
    if (mod) used[mod.affix]++
  }
  return used
}

/** Devolve uma função que diz por que um mod não pode aparecer agora (undefined = pode). */
export function makeBlocker(
  data: CraftData,
  rules: CurrencyRulesFile,
  item: CraftItem,
  opts: PoolOptions = {}
): { blocked: (mod: CraftMod) => string | undefined; open: { prefix: number; suffix: number } } | undefined {
  const base = data.base(item.base)
  if (!base) return undefined
  const limits = limitsFor(rules, opts.rarity ?? item.rarity)
  const used = usedSlots(data, item)
  const open = {
    prefix: Math.max(0, limits.prefix - used.prefix),
    suffix: Math.max(0, limits.suffix - used.suffix)
  }
  const usedGroups = new Set<string>()
  for (const m of item.mods) for (const g of data.mod(m.modId)?.groups ?? []) usedGroups.add(g)

  // Greater/Perfect: por família, se nenhum tier alcança o mínimo, o tier mais alto continua valendo.
  const minLevel = opts.minModLevel ?? 0
  const floorByFamily = new Map<string, number>()
  if (minLevel > 0) {
    for (const m of data.spawnable(base)) {
      if (m.level > item.itemLevel) continue
      const key = `${m.family}|${m.affix}`
      floorByFamily.set(key, Math.max(floorByFamily.get(key) ?? 0, m.level))
    }
  }
  const blocked = (mod: CraftMod): string | undefined => {
    if (data.weight(mod) <= 0) return 'peso 0 (sobrescrita sua)'
    if (mod.level > item.itemLevel) return `item level baixo (precisa ${mod.level})`
    if (usedGroups.size && mod.groups.some((g) => usedGroups.has(g))) return 'grupo já existe no item'
    if (open[mod.affix] <= 0) return `${SIDE_LABEL[mod.affix]} cheios`
    if (opts.side && mod.affix !== opts.side) return `omen: só ${SIDE_LABEL[opts.side]}`
    if (minLevel > 0 && mod.level < minLevel) {
      const best = floorByFamily.get(`${mod.family}|${mod.affix}`) ?? 0
      if (best >= minLevel || mod.level < best) return `abaixo do nível mínimo ${minLevel} (Greater/Perfect)`
    }
    return undefined
  }
  return { blocked, open }
}

export function buildPool(
  data: CraftData,
  rules: CurrencyRulesFile,
  item: CraftItem,
  opts: PoolOptions = {}
): Pool {
  const base = data.base(item.base)
  const blocker = makeBlocker(data, rules, item, opts)
  if (!base || !blocker) return { entries: [], totalWeight: 0, open: { prefix: 0, suffix: 0 } }
  const tiers = data.tiers(base)
  const entries: PoolEntry[] = []
  let totalWeight = 0
  for (const mod of data.spawnable(base)) {
    const weight = data.weight(mod)
    const blocked = blocker.blocked(mod)
    if (!blocked) totalWeight += weight
    entries.push({ mod, tier: tiers.get(mod.id) ?? 0, weight, chance: 0, ...(blocked ? { blocked } : {}) })
  }
  for (const e of entries) e.chance = e.blocked || totalWeight === 0 ? 0 : e.weight / totalWeight
  return { entries, totalWeight, open: blocker.open }
}

/** Ordena para mostrar: prefixos, sufixos, família, tier. */
export function sortPool(entries: PoolEntry[]): PoolEntry[] {
  return [...entries].sort(
    (a, b) =>
      (a.mod.affix === b.mod.affix ? 0 : a.mod.affix === 'prefix' ? -1 : 1) ||
      (a.mod.family < b.mod.family ? -1 : a.mod.family > b.mod.family ? 1 : 0) ||
      a.tier - b.tier
  )
}

/** Sorteia o próximo mod sem montar a lista inteira (rápido, para a simulação). */
export function pickMod(
  data: CraftData,
  rules: CurrencyRulesFile,
  item: CraftItem,
  opts: PoolOptions,
  rng: () => number
): CraftMod | undefined {
  const base = data.base(item.base)
  const blocker = makeBlocker(data, rules, item, opts)
  if (!base || !blocker) return undefined
  const list = data.spawnable(base)
  const ok: CraftMod[] = []
  let total = 0
  for (const m of list) {
    if (blocker.blocked(m)) continue
    ok.push(m)
    total += data.weight(m)
  }
  if (total <= 0) return undefined
  let r = rng() * total
  for (const m of ok) {
    r -= data.weight(m)
    if (r < 0) return m
  }
  return ok[ok.length - 1]
}

/** Sorteia um mod do pool pelo peso (rng em [0,1)). */
export function pickWeighted(pool: Pool, rng: () => number): PoolEntry | undefined {
  if (pool.totalWeight <= 0) return undefined
  let r = rng() * pool.totalWeight
  let last: PoolEntry | undefined
  for (const e of pool.entries) {
    if (e.blocked) continue
    last = e
    r -= e.weight
    if (r < 0) return e
  }
  return last
}
