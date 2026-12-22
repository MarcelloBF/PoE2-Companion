/** Árvore de passivas para a tela (montada no main a partir do tree.json do PoB2). */

export type TreeNodeKind = 'normal' | 'notable' | 'keystone' | 'jewel' | 'attribute' | 'start'

export interface TreeNodeView {
  id: number
  x: number
  y: number
  name: string
  stats: string[]
  kind: TreeNodeKind
  ascendancy?: string
}

export interface TreeEdge {
  a: number
  b: number
  /** Ligação curva: arco em volta do centro do grupo. */
  arc?: { cx: number; cy: number; r: number }
}

export interface TreeLayout {
  version: string
  nodes: TreeNodeView[]
  edges: TreeEdge[]
  bounds: { minX: number; minY: number; maxX: number; maxY: number }
}

export interface TreeAllocation {
  buildName: string
  nodes: number[]
  /** Nós de cada weapon set (numeração do PoB: 1, 2, 3). */
  weaponSets: Record<number, number[]>
  /** Armas e pontos de cada weapon set. */
  weaponSetInfo: WeaponSetInfo[]
}

export interface WeaponSetInfo {
  set: number
  weapons: Array<{ slot: string; name: string }>
  /** Nós da árvore pegos só neste set (notables primeiro). */
  nodes: Array<{ id: number; name: string; kind: TreeNodeKind }>
  points: number
}

export interface PassiveTreeData {
  layout?: TreeLayout
  character?: TreeAllocation
  reference?: TreeAllocation
  /** De onde veio a árvore (pasta do PoB e versão). */
  source?: string
  error?: string
  warnings: string[]
}
