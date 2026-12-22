/**
 * Árvore de passivas a partir do tree.json do Path of Building 2 instalado (arquivo local,
 * nada de scraping). Calcula a posição de cada nó como o PoB faz e compara os nós pegos
 * pelo seu personagem com os da build de referência.
 */
import type { TreeEdge, TreeLayout, TreeNodeKind, TreeNodeView, WeaponSetInfo } from '../shared/tree'
import type { BuildSlotItem } from './types'

export type { TreeEdge, TreeLayout, TreeNodeKind, TreeNodeView }

// ---------- Formato do tree.json (só o que usamos) ----------

export interface RawTreeNode {
  skill: number
  group?: number
  orbit?: number
  orbitIndex?: number
  name?: string
  stats?: string[]
  connections?: Array<{ id: number; orbit: number }>
  isNotable?: boolean
  isKeystone?: boolean
  isJewelSocket?: boolean
  isAttribute?: boolean
  isOnlyImage?: boolean
  isAscendancyStart?: boolean
  ascendancyName?: string
  classesStart?: string[]
}

interface RawGroup {
  x: number
  y: number
  orbits?: number[]
  nodes?: number[]
}

export interface RawTree {
  constants: { orbitRadii: number[]; orbitAnglesByOrbit: number[][] }
  /** No PoE2 é uma lista e o "group" do nó começa em 1 (como no Lua do PoB). */
  groups: RawGroup[] | Record<string, RawGroup>
  nodes: Record<string, RawTreeNode>
  classes?: Array<{ name: string; ascendancies?: Array<{ id: string; internalId?: string; name: string }> }>
}

export function buildTreeLayout(
  raw: RawTree,
  opts: { version: string; ascendancyInternalId?: string }
): TreeLayout {
  const ascendancy = ascendancyName(raw, opts.ascendancyInternalId)
  const groupOf = (g: number): RawGroup | undefined =>
    Array.isArray(raw.groups) ? raw.groups[g - 1] : raw.groups[String(g)]
  const nodes = new Map<number, TreeNodeView & { group: number; orbit: number }>()

  for (const n of Object.values(raw.nodes)) {
    if (n.isOnlyImage || n.group === undefined) continue
    if (n.ascendancyName && n.ascendancyName !== ascendancy) continue
    const g = groupOf(n.group)
    if (!g) continue
    const orbit = n.orbit ?? 0
    const r = raw.constants.orbitRadii[orbit] ?? 0
    const angle = raw.constants.orbitAnglesByOrbit[orbit]?.[n.orbitIndex ?? 0] ?? 0
    nodes.set(n.skill, {
      id: n.skill,
      x: g.x + Math.sin(angle) * r,
      y: g.y - Math.cos(angle) * r,
      name: n.name ?? '',
      stats: n.stats ?? [],
      kind: kindOf(n),
      ...(n.ascendancyName ? { ascendancy: n.ascendancyName } : {}),
      group: n.group,
      orbit
    })
  }

  const edges: TreeEdge[] = []
  const seen = new Set<string>()
  for (const n of Object.values(raw.nodes)) {
    const a = nodes.get(n.skill)
    if (!a) continue
    for (const c of n.connections ?? []) {
      const b = nodes.get(c.id)
      if (!b || a.id === b.id) continue
      // A ascendência fica num círculo à parte: não liga com a árvore principal.
      if ((a.ascendancy ?? '') !== (b.ascendancy ?? '')) continue
      const key = a.id < b.id ? `${a.id}-${b.id}` : `${b.id}-${a.id}`
      if (seen.has(key)) continue
      seen.add(key)
      const edge: TreeEdge = { a: a.id, b: b.id }
      if (a.group === b.group && a.orbit === b.orbit && a.orbit > 0) {
        const g = groupOf(a.group)!
        edge.arc = { cx: g.x, cy: g.y, r: raw.constants.orbitRadii[a.orbit] ?? 0 }
      }
      edges.push(edge)
    }
  }

  const list: TreeNodeView[] = [...nodes.values()].map((n) => {
    const view: TreeNodeView = { id: n.id, x: n.x, y: n.y, name: n.name, stats: n.stats, kind: n.kind }
    if (n.ascendancy) view.ascendancy = n.ascendancy
    return view
  })
  const xs = list.map((n) => n.x)
  const ys = list.map((n) => n.y)
  return {
    version: opts.version,
    nodes: list,
    edges,
    bounds: { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) }
  }
}

function kindOf(n: RawTreeNode): TreeNodeKind {
  if (n.classesStart?.length || n.isAscendancyStart) return 'start'
  if (n.isKeystone) return 'keystone'
  if (n.isNotable) return 'notable'
  if (n.isJewelSocket) return 'jewel'
  if (n.isAttribute) return 'attribute'
  return 'normal'
}

/** "Duelist1" -> nome da ascendência usado nos nós ("Witchhunter"...). */
export function ascendancyName(raw: RawTree, internalId: string | undefined): string | undefined {
  if (!internalId) return undefined
  for (const c of raw.classes ?? [])
    for (const a of c.ascendancies ?? []) if (a.internalId === internalId) return a.name
  return undefined
}

// ---------- Nós pegos (XML do PoB) ----------

export interface TreeSpec {
  treeVersion?: string
  ascendancyInternalId?: string
  nodes: number[]
  /** <WeaponSetN nodes="..."/> dentro da spec: nós pegos só naquele weapon set. */
  weaponSets: Record<number, number[]>
}

export function parseTreeSpec(xml: string): TreeSpec | undefined {
  // Cada <Spec ...> pode ser vazia (/>) ou ter filhos (<WeaponSet1 .../>) até </Spec>.
  const specs = [...xml.matchAll(/<Spec\b([^>]*?)(\/>|>([\s\S]*?)<\/Spec>)/g)].map((m) => ({
    attrs: m[1]!,
    body: m[3] ?? ''
  }))
  if (specs.length === 0) return undefined
  const active = Number(/<Tree\b[^>]*\bactiveSpec="(\d+)"/.exec(xml)?.[1] ?? '1')
  const { attrs, body } = specs[Math.min(Math.max(active, 1), specs.length) - 1]!
  const attr = (name: string) => new RegExp(`\\b${name}="([^"]*)"`).exec(attrs)?.[1]
  const out: TreeSpec = { nodes: idList(attr('nodes')), weaponSets: {} }
  for (const m of body.matchAll(/<WeaponSet(\d+)\b[^>]*\bnodes="([^"]*)"/g))
    out.weaponSets[Number(m[1])] = idList(m[2])
  const version = attr('treeVersion')
  if (version) out.treeVersion = version
  const asc = attr('ascendancyInternalId')
  if (asc && asc !== 'nil') out.ascendancyInternalId = asc
  return out
}

function idList(s: string | undefined): number[] {
  return (s ?? '')
    .split(',')
    .map((x) => Number(x.trim()))
    .filter((n) => Number.isInteger(n) && n > 0)
}

/** Slots de arma de cada weapon set no PoB (o set 2 é o "Swap"). */
const WEAPON_SLOTS: Record<number, Array<{ slot: string; label: string }>> = {
  1: [
    { slot: 'Weapon 1', label: 'Arma principal' },
    { slot: 'Weapon 2', label: 'Mão secundária' }
  ],
  2: [
    { slot: 'Weapon 1 Swap', label: 'Arma principal' },
    { slot: 'Weapon 2 Swap', label: 'Mão secundária' }
  ]
}

/** Armas e pontos de passiva de cada weapon set (numeração do PoB). */
export function weaponSetsOf(slots: BuildSlotItem[], spec: TreeSpec, layout: TreeLayout): WeaponSetInfo[] {
  const byId = new Map(layout.nodes.map((n) => [n.id, n]))
  const numbers = new Set<number>(Object.keys(spec.weaponSets).map(Number))
  const weaponsOf = (set: number) =>
    (WEAPON_SLOTS[set] ?? []).flatMap(({ slot, label }) => {
      const s = slots.find((x) => x.slot === slot)
      if (!s?.item) return []
      const { name, baseType } = s.item
      return [{ slot: label, name: name && name !== baseType ? `${name} (${baseType})` : baseType }]
    })
  for (const set of Object.keys(WEAPON_SLOTS).map(Number)) if (weaponsOf(set).length) numbers.add(set)
  const rank = (k: TreeNodeKind) => (k === 'keystone' ? 0 : k === 'notable' ? 1 : k === 'jewel' ? 2 : 3)
  return [...numbers]
    .sort((a, b) => a - b)
    .map((set) => {
      const ids = spec.weaponSets[set] ?? []
      const nodes = ids
        .map((id) => byId.get(id))
        .filter((n): n is TreeNodeView => !!n)
        .map((n) => ({ id: n.id, name: n.name, kind: n.kind }))
        .sort((a, b) => rank(a.kind) - rank(b.kind) || a.name.localeCompare(b.name))
      return { set, weapons: weaponsOf(set), nodes, points: ids.length }
    })
}

export function diffAllocations(
  character: number[],
  reference: number[]
): { both: number[]; missing: number[]; extra: number[] } {
  const c = new Set(character)
  const r = new Set(reference)
  return {
    both: character.filter((n) => r.has(n)),
    missing: reference.filter((n) => !c.has(n)),
    extra: character.filter((n) => !r.has(n))
  }
}
