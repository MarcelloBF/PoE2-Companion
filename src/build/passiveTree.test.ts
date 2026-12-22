import { describe, expect, it } from 'vitest'
import { buildTreeLayout, diffAllocations, parseTreeSpec, weaponSetsOf, type RawTree } from './passiveTree'

/** Árvore mínima no formato do tree.json do PoB2. */
const RAW: RawTree = {
  constants: {
    orbitRadii: [0, 82, 162],
    orbitAnglesByOrbit: [[0], [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2], []]
  },
  groups: {
    '1': { x: 100, y: 200, orbits: [0, 1], nodes: [10, 11, 12] },
    '2': { x: 5000, y: 0, orbits: [0], nodes: [20] },
    '3': { x: 9000, y: 9000, orbits: [0], nodes: [30, 31] }
  },
  classes: [
    { name: 'Mercenary', ascendancies: [{ id: 'Witchhunter', internalId: 'Duelist1', name: 'Witchhunter' }] }
  ],
  nodes: {
    '10': {
      skill: 10,
      group: 1,
      orbit: 0,
      orbitIndex: 0,
      name: 'Início',
      stats: [],
      classesStart: ['Mercenary'],
      connections: [{ id: 11, orbit: 0 }]
    },
    '11': {
      skill: 11,
      group: 1,
      orbit: 1,
      orbitIndex: 0,
      name: 'Vida',
      stats: ['+10 to maximum Life'],
      connections: [
        { id: 12, orbit: 1 },
        { id: 10, orbit: 0 }
      ]
    },
    '12': {
      skill: 12,
      group: 1,
      orbit: 1,
      orbitIndex: 1,
      name: 'Grande Vida',
      isNotable: true,
      stats: ['+30 to maximum Life'],
      connections: [{ id: 20, orbit: 0 }]
    },
    '20': {
      skill: 20,
      group: 2,
      orbit: 0,
      orbitIndex: 0,
      name: 'Fortaleza',
      isKeystone: true,
      stats: ['x'],
      connections: []
    },
    '30': {
      skill: 30,
      group: 3,
      orbit: 0,
      orbitIndex: 0,
      name: 'Asc',
      ascendancyName: 'Witchhunter',
      stats: ['y'],
      connections: [{ id: 31, orbit: 0 }]
    },
    '31': {
      skill: 31,
      group: 3,
      orbit: 0,
      orbitIndex: 0,
      name: 'Outra asc',
      ascendancyName: 'Deadeye',
      stats: [],
      connections: []
    },
    '40': {
      skill: 40,
      group: 1,
      orbit: 0,
      orbitIndex: 0,
      name: 'Maestria',
      isOnlyImage: true,
      stats: [],
      connections: [{ id: 10, orbit: 0 }]
    }
  }
}

describe('buildTreeLayout (posição dos nós)', () => {
  const layout = buildTreeLayout(RAW, { version: '1_0', ascendancyInternalId: 'Duelist1' })
  const node = (id: number) => layout.nodes.find((n) => n.id === id)

  it('posição = centro do grupo + raio da órbita no ângulo (como o PoB)', () => {
    expect(node(10)).toMatchObject({ x: 100, y: 200, kind: 'start' })
    expect(node(11)!.x).toBeCloseTo(100)
    expect(node(11)!.y).toBeCloseTo(200 - 82) // ângulo 0 = para cima
    expect(node(12)!.x).toBeCloseTo(100 + 82) // 90° = para a direita
    expect(node(12)!.y).toBeCloseTo(200)
  })

  it('classifica os nós e esconde maestrias e ascendências de outras classes', () => {
    expect(node(12)!.kind).toBe('notable')
    expect(node(20)!.kind).toBe('keystone')
    expect(node(30)).toMatchObject({ ascendancy: 'Witchhunter' })
    expect(node(31)).toBeUndefined()
    expect(node(40)).toBeUndefined()
  })

  it('liga os nós sem repetir; na mesma órbita do mesmo grupo a ligação é um arco', () => {
    const keys = layout.edges.map((e) => [e.a, e.b].sort((x, y) => x - y).join('-'))
    expect(new Set(keys).size).toBe(keys.length)
    expect(keys).toContain('10-11')
    const arc = layout.edges.find((e) => [e.a, e.b].sort().join('-') === '11-12')!
    expect(arc.arc).toEqual({ cx: 100, cy: 200, r: 82 })
    expect(layout.edges.find((e) => e.a === 12 && e.b === 20)!.arc).toBeUndefined()
  })

  it('calcula os limites para o zoom inicial', () => {
    expect(layout.bounds.minX).toBeLessThanOrEqual(100)
    expect(layout.bounds.maxX).toBeGreaterThanOrEqual(9000)
  })
})

describe('buildTreeLayout com grupos em lista (formato do PoE2)', () => {
  it('o grupo N do nó é o item N-1 da lista', () => {
    const groups = RAW.groups as Record<string, { x: number; y: number }>
    const asList: RawTree = { ...RAW, groups: [groups['1']!, groups['2']!, groups['3']!] }
    const l = buildTreeLayout(asList, { version: '1_0', ascendancyInternalId: 'Duelist1' })
    expect(l.nodes.find((n) => n.id === 20)).toMatchObject({ x: 5000, y: 0 })
    expect(l.nodes.find((n) => n.id === 10)).toMatchObject({ x: 100, y: 200 })
  })
})

describe('parseTreeSpec (nós pegos no XML do PoB)', () => {
  it('lê versão, ascendência e a lista de nós', () => {
    const xml =
      '<PathOfBuilding2><Tree activeSpec="1"><Spec ascendancyInternalId="Duelist1" treeVersion="1_0" nodes="10,11,12" classId="3"/></Tree></PathOfBuilding2>'
    expect(parseTreeSpec(xml)).toEqual({
      treeVersion: '1_0',
      ascendancyInternalId: 'Duelist1',
      nodes: [10, 11, 12],
      weaponSets: {}
    })
  })

  it('usa a spec ativa quando há várias', () => {
    const xml =
      '<Tree activeSpec="2"><Spec treeVersion="1_0" nodes="1"></Spec><Spec treeVersion="1_0" nodes="2,3"></Spec></Tree>'
    expect(parseTreeSpec(xml)?.nodes).toEqual([2, 3])
  })

  it('sem árvore devolve undefined', () => {
    expect(parseTreeSpec('<PathOfBuilding2/>')).toBeUndefined()
  })
})

describe('diffAllocations', () => {
  it('separa o que os dois têm, o que falta e o que sobra', () => {
    expect(diffAllocations([1, 2, 3], [2, 3, 4, 5])).toEqual({ both: [2, 3], missing: [4, 5], extra: [1] })
  })
})

describe('weapon sets', () => {
  const xml =
    '<Tree activeSpec="1"><Spec treeVersion="1_0" nodes="10,11,12,20"><WeaponSet1 nodes="11,12"/><WeaponSet3 nodes="20"/></Spec></Tree>'

  it('lê os nós de cada weapon set da spec ativa', () => {
    expect(parseTreeSpec(xml)?.weaponSets).toEqual({ 1: [11, 12], 3: [20] })
  })

  it('sem weapon sets fica vazio', () => {
    expect(parseTreeSpec('<Tree><Spec nodes="1,2"/></Tree>')?.weaponSets).toEqual({})
  })

  it('junta armas e pontos de cada set, com o nome dos nós', () => {
    const layout = buildTreeLayout(RAW, { version: '1_0' })
    const sets = weaponSetsOf(
      [
        { slot: 'Weapon 1', item: { name: 'Rift Fang', baseType: 'Montante' } as never },
        { slot: 'Weapon 1 Swap', item: { name: '', baseType: 'Tower Shield' } as never },
        { slot: 'Helmet', item: { name: 'X', baseType: 'Y' } as never }
      ],
      parseTreeSpec(xml)!,
      layout
    )
    expect(sets.map((s) => s.set)).toEqual([1, 2, 3])
    expect(sets[0]!.weapons).toEqual([{ slot: 'Arma principal', name: 'Rift Fang (Montante)' }])
    expect(sets[0]!.nodes.map((n) => n.name)).toEqual(['Grande Vida', 'Vida']) // notables primeiro
    expect(sets[0]!.points).toBe(2)
    expect(sets[1]!.weapons[0]!.name).toBe('Tower Shield')
    expect(sets[1]!.points).toBe(0)
    expect(sets[2]!.nodes[0]!.name).toBe('Fortaleza')
  })
})
