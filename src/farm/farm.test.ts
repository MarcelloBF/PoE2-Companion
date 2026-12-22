import { describe, expect, it } from 'vitest'
import type { ExchangeOverview } from '../services/poeNinja'
import currency from '../services/fixtures/ninja-exchange-currency.json'
import type { FarmEntry, FarmSession, FarmStrategy } from '../shared/farm'
import breach from './fixtures/ninja-breach.json'
import fragments from './fixtures/ninja-fragments.json'
import ritual from './fixtures/ninja-ritual.json'
import {
  buildMarket,
  DEFAULT_MECHANICS,
  findOpportunities,
  mechanicFor,
  normalizeMechanics,
  PriceIndex
} from './market'
import { rankSessions } from './ranking'
import { elapsedMs, pauseSession, resumeSession, summarizeSession } from './session'
import { DEFAULT_STRATEGIES, normalizeStrategies, priceStrategy, strategyFromIdea } from './strategies'

const ex = (o: unknown) => o as ExchangeOverview
const exchanges = [
  { type: 'Currency', overview: ex(currency) },
  { type: 'Breach', overview: ex(breach) },
  { type: 'Ritual', overview: ex(ritual) },
  { type: 'Fragments', overview: ex(fragments) }
]
const index = new PriceIndex(exchanges)

describe('mercado', () => {
  it('acha a mecânica pelo nome (vence) ou pela categoria do poe.ninja', () => {
    expect(mechanicFor({ name: 'Breachlord Sac', category: 'Fragments' }, DEFAULT_MECHANICS)).toBe('Breach')
    expect(mechanicFor({ name: 'Omen of Chance', category: 'Ritual' }, DEFAULT_MECHANICS)).toBe('Ritual')
    expect(mechanicFor({ name: 'Simulacrum', category: 'Delirium' }, DEFAULT_MECHANICS)).toBe('Delirium')
    expect(mechanicFor({ name: 'Divine Orb', category: 'Currency' }, DEFAULT_MECHANICS)).toBeUndefined()
  })

  it('monta top por categoria, em alta/em queda e resumo por mecânica', () => {
    const m = buildMarket({ exchanges, uniques: [], mechanics: DEFAULT_MECHANICS, topN: 5 })
    const frag = m.categories.find((c) => c.type === 'Fragments')!
    expect(frag.top[0]!.name).toBe('Azmeri Reliquary Key')
    expect(frag.top).toHaveLength(5)
    expect(frag.top[0]!.valueExalted).toBeCloseTo(164 * 331.2, 0)
    // Em alta: maior variação positiva primeiro; em queda: mais negativa primeiro
    expect(m.risers[0]!.change7d!).toBeGreaterThanOrEqual(m.risers[1]!.change7d!)
    expect(m.fallers[0]!.change7d!).toBeLessThan(0)
    expect(m.fallers[0]!.change7d!).toBeLessThanOrEqual(m.fallers[1]!.change7d!)
    const breachSummary = m.mechanics.find((x) => x.mechanic === 'Breach')!
    expect(breachSummary.best.some((i) => i.name === 'Breachlord Sac')).toBe(true)
    // Ordenado pelo valor dos itens mais caros
    expect(m.mechanics[0]!.topValueDivine).toBeGreaterThanOrEqual(m.mechanics[1]!.topValueDivine)
  })

  it('índice de preços encontra pelo nome (sem diferenciar maiúsculas)', () => {
    expect(index.divine('divine orb')).toBe(1)
    expect(index.divine('Breachlord Sac')).toBe(5.16)
    expect(index.divine('Item que não existe')).toBeUndefined()
    expect(index.exaltedPerDivine).toBeCloseTo(331.2, 0) // taxa da categoria Currency
  })
})

describe('câmbio (só aviso)', () => {
  const line = (id: string, value: number, data: number[], pair?: [string, number]) => ({
    id,
    primaryValue: value,
    maxVolumeCurrency: pair?.[0],
    maxVolumeRate: pair?.[1],
    sparkline: { totalChange: data.at(-1)!, data }
  })
  const overview = ex({
    core: { items: [], rates: { exalted: 300 }, primary: 'divine', secondary: 'exalted' },
    items: [
      { id: 'divine', name: 'Divine Orb' },
      { id: 'chaos', name: 'Chaos Orb' },
      { id: 'regal', name: 'Regal Orb' },
      { id: 'alch', name: 'Orb of Alchemy' }
    ],
    lines: [
      line('divine', 1, [0, 0, 0, 0, 0, 0, 0]),
      line('chaos', 0.04, [0, 0, 0, 0, 0, 0, 0]),
      // Caiu 40% em 7 dias: hoje está bem abaixo da média
      line('regal', 0.006, [0, -5, -10, -20, -30, -35, -40]),
      // Par mais negociado: 12 alch por chaos, mas pelos valores em Divine seriam 10
      line('alch', 0.004, [0, 0, 0, 0, 0, 0, 0], ['chaos', 12])
    ]
  })

  it('destaca preço fora da média de 7 dias e mostra o cálculo', () => {
    const ops = findOpportunities(overview, { averageThreshold: 15, pairThreshold: 5 })
    const regal = ops.find((o) => o.itemId === 'regal')!
    expect(regal.kind).toBe('below-average')
    expect(regal.deviation).toBeLessThan(-15)
    expect(regal.explanation).toMatch(/Média de 7 dias/)
  })

  it('destaca par de troca diferente do valor cruzado', () => {
    const ops = findOpportunities(overview, { averageThreshold: 15, pairThreshold: 5 })
    const alch = ops.find((o) => o.itemId === 'alch')!
    expect(alch.kind).toBe('pair-mismatch')
    expect(alch.deviation).toBeCloseTo(20, 0)
    expect(alch.explanation).toMatch(/12 .*por 1 Chaos Orb/)
    expect(ops.some((o) => o.itemId === 'chaos')).toBe(false)
  })
})

describe('estratégias', () => {
  it('começa com 2 exemplos marcados', () => {
    expect(DEFAULT_STRATEGIES).toHaveLength(2)
    expect(DEFAULT_STRATEGIES.every((s) => s.example)).toBe(true)
  })

  it('valida o arquivo editado à mão', () => {
    const list = normalizeStrategies([
      { name: '  Breach  ', costs: [{ name: 'Breach Splinter', quantity: '10' }, { name: '' }] },
      'lixo',
      { name: '' }
    ])
    expect(list).toHaveLength(1)
    expect(list[0]!.name).toBe('Breach')
    expect(list[0]!.costs).toEqual([{ name: 'Breach Splinter', quantity: 10 }])
    expect(list[0]!.id).toMatch(/^[a-z0-9-]+$/)
  })

  it('custo por mapa com preços atuais e preço manual', () => {
    const s: FarmStrategy = {
      id: 'x',
      name: 'X',
      mechanic: 'Breach',
      description: '',
      costs: [
        { name: 'Breachlord Sac', quantity: 1 },
        { name: 'Waystone (Tier 15)', quantity: 1, manualPriceExalted: 33.12 },
        { name: 'Coisa sem preço', quantity: 2 }
      ],
      expectedDrops: [],
      requirements: '',
      notes: ''
    }
    const card = priceStrategy(s, index)
    expect(card.costPerMapDivine).toBeCloseTo(5.16 + 0.1, 2)
    expect(card.unpriced).toEqual(['Coisa sem preço'])
    expect(card.costs[1]!.source).toBe('manual')
  })
})

const HOUR = 3_600_000
const baseSession: FarmSession = {
  id: 1,
  strategyId: 'x',
  strategyName: 'X',
  mechanic: 'Breach',
  character: 'Eu',
  league: 'Liga',
  startedAt: 0,
  activeMs: 0,
  runningSince: 0,
  maps: 0,
  status: 'running'
}
const entry = (
  kind: 'cost' | 'loot',
  name: string,
  quantity: number,
  unit: number,
  map = false
): FarmEntry => ({
  id: Math.random(),
  sessionId: 1,
  at: 0,
  kind,
  name,
  quantity,
  unitDivine: unit,
  totalDivine: unit * quantity,
  source: 'ninja',
  map
})

describe('sessão', () => {
  it('conta o tempo com pausa', () => {
    let s = pauseSession(baseSession, HOUR) // 1 h rodando
    expect(elapsedMs(s, 5 * HOUR)).toBe(HOUR) // pausada não conta
    s = resumeSession(s, 5 * HOUR)
    expect(elapsedMs(s, 5.5 * HOUR)).toBe(1.5 * HOUR)
  })

  it('resume lucro, custo, Divine/hora, por mapa e top 5 drops', () => {
    const s = { ...pauseSession(baseSession, 2 * HOUR), maps: 4 }
    const entries = [
      entry('cost', 'Waystone', 4, 0.1, true),
      entry('loot', 'Divine Orb', 3, 1),
      entry('loot', 'Exalted Orb', 300, 1 / 300),
      entry('loot', 'Breach Splinter', 100, 0.001),
      entry('loot', 'Divine Orb', 1, 1),
      entry('loot', 'A', 1, 0.01),
      entry('loot', 'B', 1, 0.02),
      entry('loot', 'C', 1, 0.03)
    ]
    const sum = summarizeSession(s, entries, 10 * HOUR)
    expect(sum.costDivine).toBeCloseTo(0.4)
    expect(sum.lootDivine).toBeCloseTo(4 + 1 + 0.1 + 0.06)
    expect(sum.netDivine).toBeCloseTo(sum.lootDivine - 0.4)
    expect(sum.divinePerHour).toBeCloseTo(sum.netDivine / 2)
    expect(sum.profitPerMap).toBeCloseTo(sum.netDivine / 4)
    expect(sum.topDrops).toHaveLength(5)
    // Mesmo item soma: 4 Divine
    expect(sum.topDrops[0]).toEqual({ name: 'Divine Orb', quantity: 4, totalDivine: 4 })
  })

  it('preço fica congelado no registro (não recalcula)', () => {
    const e = entry('loot', 'Divine Orb', 2, 1)
    const sum = summarizeSession(baseSession, [{ ...e, unitDivine: 999 }], HOUR)
    expect(sum.lootDivine).toBe(2) // usa o total gravado
  })
})

describe('ranking', () => {
  const sum = (strategy: string, character: string, hours: number, net: number) =>
    summarizeSession(
      {
        ...baseSession,
        strategyName: strategy,
        character,
        status: 'finished',
        runningSince: undefined,
        activeMs: hours * HOUR
      },
      [entry('loot', 'Divine Orb', net, 1)],
      0
    )

  it('Divine/hora médio por estratégia e aviso de poucas sessões', () => {
    const rows = rankSessions(
      [
        sum('Breach', 'A', 1, 4),
        sum('Breach', 'A', 1, 2),
        sum('Breach', 'B', 2, 6),
        sum('Ritual', 'A', 1, 10)
      ],
      'strategy',
      3
    )
    expect(rows[0]).toMatchObject({ key: 'Ritual', sessions: 1, divinePerHour: 10, lowSample: true })
    expect(rows[1]).toMatchObject({
      key: 'Breach',
      sessions: 3,
      hours: 4,
      netDivine: 12,
      divinePerHour: 3,
      lowSample: false
    })
  })

  it('agrupa por personagem e ignora sessões em andamento', () => {
    const running = summarizeSession(baseSession, [entry('loot', 'Divine Orb', 50, 1)], HOUR)
    const rows = rankSessions([sum('Breach', 'A', 1, 4), sum('Breach', 'B', 1, 2), running], 'character', 3)
    expect(rows.map((r) => r.key)).toEqual(['A', 'B'])
  })
})

describe('armazenamento das sessões', () => {
  it('grava sessão e registros, e apaga os registros junto', async () => {
    const { openDatabase } = await import('../services/db')
    const { FarmStore } = await import('./farmStore')
    const store = new FarmStore(openDatabase(':memory:'))
    const s = store.create(baseSession)
    expect(store.active()?.id).toBe(s.id)
    store.addEntry({ ...entry('loot', 'Divine Orb', 2, 1), sessionId: s.id })
    store.addEntry({ ...entry('cost', 'Waystone', 1, 0.1, true), sessionId: s.id })
    expect(store.entries(s.id)).toHaveLength(2)
    expect(store.entries(s.id).find((e) => e.kind === 'cost')?.map).toBe(true)
    store.update({ ...s, status: 'finished', runningSince: undefined, activeMs: HOUR, endedAt: HOUR })
    expect(store.active()).toBeUndefined()
    expect(store.get(s.id)?.activeMs).toBe(HOUR)
    store.remove(s.id)
    expect(store.entries(s.id)).toHaveLength(0)
  })
})

describe('em alta / em queda', () => {
  it('ignora únicos com poucos anúncios (variação de +20.000% é ruído)', () => {
    const line = (id: number, name: string, listingCount: number, totalChange: number) => ({
      id,
      name,
      baseType: 'Leather Belt',
      primaryValue: 5,
      listingCount,
      sparkLine: { totalChange, data: [] }
    })
    const market = buildMarket({
      exchanges: [{ type: 'Currency', overview: currency as unknown as ExchangeOverview }],
      uniques: [
        {
          type: 'UniqueAccessories',
          overview: { lines: [line(1, 'Raro Demais', 2, 20000), line(2, 'Liquido', 40, 50)] } as never
        }
      ],
      mechanics: DEFAULT_MECHANICS,
      topN: 50
    })
    const names = market.risers.map((r) => r.name)
    expect(names).toContain('Liquido')
    expect(names).not.toContain('Raro Demais')
  })
})

describe('ideias do mercado', () => {
  const market = () =>
    buildMarket({
      exchanges: [
        { type: 'Currency', overview: currency as unknown as ExchangeOverview },
        { type: 'Breach', overview: breach as unknown as ExchangeOverview },
        { type: 'Fragments', overview: fragments as unknown as ExchangeOverview }
      ],
      uniques: [],
      mechanics: DEFAULT_MECHANICS,
      topN: 10
    })

  it('separa o que custa para rodar (entrada) do que vale dropar', () => {
    const breachIdea = market().mechanics.find((m) => m.mechanic === 'Breach')!
    expect(breachIdea.entries.map((e) => e.name)).toContain('Breachstone')
    expect(breachIdea.drops.map((d) => d.name)).not.toContain('Breachstone')
    expect(breachIdea.drops.length).toBeGreaterThan(0)
    const values = breachIdea.drops.map((d) => d.valueDivine)
    expect(values).toEqual([...values].sort((a, b) => b - a))
  })

  it('chaves de boss contam como entrada', () => {
    const bosses = market().mechanics.find((m) => m.mechanic.startsWith('Bosses'))!
    expect(bosses.entries.some((e) => e.name.includes('Reliquary Key'))).toBe(true)
  })

  it('mechanics.json antigo (sem entryNames) recebe a lista padrão da mesma mecânica', () => {
    const cfg = normalizeMechanics({
      version: 1,
      mechanics: [
        { name: 'Breach', categories: ['Breach'], names: ['Breach'] },
        { name: 'Minha mecânica', categories: [], names: ['Coisa'] }
      ]
    })
    expect(cfg.mechanics[0]!.entryNames).toContain('Breachstone')
    expect(cfg.mechanics[1]!.entryNames).toEqual([])
    // Se o usuário escreveu a lista (mesmo vazia), vale a dele.
    const own = normalizeMechanics({
      mechanics: [{ name: 'Breach', categories: [], names: [], entryNames: [] }]
    })
    expect(own.mechanics[0]!.entryNames).toEqual([])
  })

  it('monta o rascunho de estratégia só com o que o usuário escolheu', () => {
    const idea = market().mechanics.find((m) => m.mechanic === 'Breach')!
    const s = strategyFromIdea(idea, ['Breachstone'], { league: 'Liga X', date: new Date(2026, 11, 20) })
    expect(s.id).toBe('')
    expect(s.example).toBeUndefined()
    expect(s.mechanic).toBe('Breach')
    expect(s.costs).toEqual([
      { name: 'Waystone', quantity: 1 },
      { name: 'Breachstone', quantity: 1 }
    ])
    expect(s.expectedDrops).toEqual(idea.drops.slice(0, 5).map((d) => d.name))
    expect(s.notes).toMatch(/poe\.ninja/)
    expect(s.notes).toMatch(/Liga X/)
    expect(s.notes).toMatch(/não é garantia/i)
  })
})
