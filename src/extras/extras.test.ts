import { describe, expect, it } from 'vitest'
import { convert, currencyOptions } from './converter'
import { summarizeHistory } from './history'
import { buildLootList, filterSnippet } from './loot'
import { buildNameQuery, evaluateWish, maxPriceDivine } from './wishlist'
import { craftJournalCsv, farmSessionsCsv, toCsv } from './csv'
import type { CurrencyRates } from '../services/currencyRates'
import type { ExchangeOverview, ItemOverview } from '../services/poeNinja'
import type { HistoryRow, WishlistEntry, WishlistListing } from '../shared/extras'
import type { SessionSummary } from '../shared/farm'
import type { CraftJournalEntry } from '../shared/crafting'

const rates: CurrencyRates = {
  divinePerUnit: new Map([
    ['divine', 1],
    ['exalted', 1 / 300],
    ['chaos', 1 / 30],
    ['annul', 0.5]
  ]),
  exaltedPerDivine: 300,
  names: new Map([
    ['divine', 'Divine Orb'],
    ['exalted', 'Exalted Orb'],
    ['chaos', 'Chaos Orb'],
    ['annul', 'Orb of Annulment']
  ])
}

describe('conversor de currency', () => {
  it('lista as currencies com nome e valor, as mais valiosas primeiro', () => {
    const opts = currencyOptions(rates)
    expect(opts[0]).toEqual({ id: 'divine', name: 'Divine Orb', divine: 1 })
    expect(opts.map((o) => o.id)).toEqual(['divine', 'annul', 'chaos', 'exalted'])
  })

  it('converte pelo valor em Divine e explica a taxa', () => {
    const opts = currencyOptions(rates)
    const r = convert(opts, 2, 'divine', 'exalted')!
    expect(r.result).toBeCloseTo(600)
    expect(r.rateText).toBe('1 Divine Orb = 300 Exalted Orb')
    const back = convert(opts, 150, 'exalted', 'divine')!
    expect(back.result).toBeCloseTo(0.5)
    expect(back.rateText).toBe('1 Divine Orb = 300 Exalted Orb')
    expect(convert(opts, 1, 'divine', 'mirror')).toBeUndefined()
  })
})

describe('histórico de preços', () => {
  const row = (at: number, divine: number | undefined, extra: Partial<HistoryRow> = {}): HistoryRow => ({
    checkedAt: at,
    league: 'Liga',
    itemName: 'Headhunter',
    baseType: 'Leather Belt',
    rarity: 'Unique',
    source: 'ninja',
    valueDivine: divine,
    valueExalted: divine === undefined ? undefined : divine * 300,
    ...extra
  })

  it('agrupa por item e liga, com mínimo, máximo e variação', () => {
    const items = summarizeHistory([
      row(1000, 10),
      row(3000, 15, { tradeUrl: 'https://x/2' }),
      row(2000, undefined),
      row(1500, 2, { itemName: 'Gold Ring', baseType: 'Gold Ring', rarity: 'Rare' }),
      row(1200, 8, { league: 'Standard' })
    ])
    expect(items).toHaveLength(3)
    const hh = items[0]!
    expect(hh.itemName).toBe('Headhunter')
    expect(hh.league).toBe('Liga')
    expect(hh.checks).toBe(3)
    expect(hh.lastAt).toBe(3000)
    expect(hh.lastDivine).toBe(15)
    expect(hh.minDivine).toBe(10)
    expect(hh.maxDivine).toBe(15)
    expect(hh.changePercent).toBeCloseTo(50)
    expect(hh.lastTradeUrl).toBe('https://x/2')
    expect(hh.points.map((p) => p.at)).toEqual([1000, 2000, 3000])
  })
})

describe('itens que vale pegar do chão', () => {
  const exchange: ExchangeOverview = {
    core: { items: [], rates: { exalted: 300 }, primary: 'divine', secondary: 'exalted' },
    items: [
      { id: 'divine', name: 'Divine Orb', category: 'Currency' },
      { id: 'chaos', name: 'Chaos Orb', category: 'Currency' },
      { id: 'trans', name: 'Orb of Transmutation', category: 'Currency' },
      { id: 'rare', name: 'Rare Thing', category: 'Currency' }
    ],
    lines: [
      { id: 'divine', primaryValue: 1, volumePrimaryValue: 5000 },
      { id: 'chaos', primaryValue: 1 / 30, volumePrimaryValue: 900 },
      { id: 'trans', primaryValue: 0.0005, volumePrimaryValue: 50 },
      { id: 'rare', primaryValue: 2, volumePrimaryValue: 0.2 }
    ]
  }
  const uniques: ItemOverview = {
    core: exchange.core,
    lines: [
      { id: 1, name: 'Big Unique', baseType: 'Leather Belt', primaryValue: 3, listingCount: 40 },
      { id: 2, name: 'Thin Unique', baseType: 'Gold Ring', primaryValue: 5, listingCount: 2 },
      { id: 3, name: 'Cheap Unique', baseType: 'Iron Ring', primaryValue: 0.001, listingCount: 300 }
    ]
  }

  it('fica só com o que vale o mínimo e tem mercado, do mais caro para o mais barato', () => {
    const rows = buildLootList({
      exchanges: [{ type: 'Currency', overview: exchange }],
      uniques: [{ type: 'UniqueAccessories', overview: uniques }],
      minExalted: 5
    })
    expect(rows.map((r) => r.name)).toEqual(['Big Unique', 'Divine Orb', 'Chaos Orb'])
    expect(rows[0]).toMatchObject({ kind: 'unique', baseType: 'Leather Belt', valueExalted: 900 })
    expect(rows[2]).toMatchObject({ kind: 'stackable', baseType: 'Chaos Orb', valueExalted: 10 })
  })

  it('gera um trecho de filtro de loot (sem mexer no filtro do usuário)', () => {
    const rows = buildLootList({
      exchanges: [{ type: 'Currency', overview: exchange }],
      uniques: [{ type: 'UniqueAccessories', overview: uniques }],
      minExalted: 5
    })
    const text = filterSnippet(rows, 5)
    expect(text).toContain('# PoE2 Companion')
    expect(text).toContain('BaseType == "Chaos Orb" "Divine Orb"')
    expect(text).toContain('Rarity Unique')
    expect(text).toContain('BaseType == "Leather Belt"')
  })
})

describe('wishlist', () => {
  const listing = (amount: number, currency: string, divine?: number): WishlistListing => ({
    amount,
    currency,
    currencyName: currency,
    divine,
    indexed: '2026-12-20T10:00:00Z'
  })

  it('monta uma busca simples por nome', () => {
    expect(buildNameQuery({ name: 'Headhunter', type: 'Leather Belt' }, 'available')).toEqual({
      query: { status: { option: 'available' }, name: 'Headhunter', type: 'Leather Belt' },
      sort: { price: 'asc' }
    })
    expect(buildNameQuery({ type: 'Divine Orb' }, 'online').query).toEqual({
      status: { option: 'online' },
      type: 'Divine Orb'
    })
  })

  it('converte o preço máximo para Divine', () => {
    expect(maxPriceDivine({ amount: 150, currency: 'exalted' }, rates)).toBeCloseTo(0.5)
    expect(maxPriceDivine({ amount: 2, currency: 'divine' }, rates)).toBe(2)
  })

  it('avisa só dos anúncios até o preço definido', () => {
    const entry: WishlistEntry = {
      id: 1,
      label: 'HH barato',
      query: {},
      maxPrice: { amount: 3, currency: 'divine' },
      createdAt: 0
    }
    const check = evaluateWish(entry, rates, {
      league: 'Liga',
      total: 12,
      listings: [
        listing(900, 'exalted', 3),
        listing(2, 'divine', 2),
        listing(5, 'divine', 5),
        listing(1, 'mirror')
      ],
      checkedAt: 99,
      tradeUrl: 'https://trade/x'
    })
    expect(check.maxDivine).toBe(3)
    expect(check.hits.map((h) => h.divine)).toEqual([2, 3])
    expect(check.cheapest?.divine).toBe(2)
    expect(check.notes.join(' ')).toMatch(/mirror/)
    const none = evaluateWish(entry, rates, {
      league: 'Liga',
      total: 1,
      listings: [listing(5, 'divine', 5)],
      checkedAt: 100
    })
    expect(none.hits).toEqual([])
    expect(none.notes.join(' ')).toMatch(/Nenhum anúncio até/)
  })
})

describe('exportar CSV', () => {
  it('separa por ponto e vírgula, usa vírgula decimal e escapa aspas', () => {
    const csv = toCsv(
      ['Nome', 'Valor'],
      [
        ['Item "raro"; bom', 1.5],
        ['Outro', undefined]
      ]
    )
    expect(csv.startsWith('\uFEFF')).toBe(true)
    expect(csv.slice(1).split('\r\n')).toEqual(['Nome;Valor', '"Item ""raro""; bom";1,5', 'Outro;', ''])
  })

  it('exporta sessões de farm', () => {
    const s = {
      session: {
        id: 1,
        strategyId: 'a',
        strategyName: 'Breach',
        mechanic: 'Breach',
        character: 'Eu',
        league: 'Liga',
        startedAt: Date.UTC(2026, 11, 20, 12, 0),
        activeMs: 3_600_000,
        maps: 10,
        status: 'finished'
      },
      elapsedMs: 3_600_000,
      lootDivine: 5,
      costDivine: 1,
      netDivine: 4,
      divinePerHour: 4,
      profitPerMap: 0.4,
      topDrops: [{ name: 'Divine Orb', quantity: 3, totalDivine: 3 }],
      entries: []
    } as SessionSummary
    const lines = farmSessionsCsv([s]).slice(1).split('\r\n')
    expect(lines[0]).toBe(
      'Início;Estratégia;Mecânica;Personagem;Liga;Status;Minutos;Mapas;Loot (Div);Custo (Div);Lucro (Div);Div/hora;Lucro/mapa (Div);Melhor drop'
    )
    expect(lines[1]).toMatch(
      /^2026-12-20 \d\d:00;Breach;Breach;Eu;Liga;finalizada;60;10;5;1;4;4;0,4;Divine Orb x3$/
    )
  })

  it('exporta o diário de craft', () => {
    const e: CraftJournalEntry = {
      id: 1,
      at: Date.UTC(2026, 11, 20, 12, 0),
      base: 'Gold Ring',
      pathTitle: 'Essência + Exalt',
      targets: [{ family: 'FireResistance', maxTier: 3, required: true }],
      usage: { exalted: 4, 'essence-x': 1 },
      expectedCostExalted: 30,
      actualCostExalted: 42.5,
      success: true,
      dataPatch: '1.0.0c'
    }
    const lines = craftJournalCsv([e]).slice(1).split('\r\n')
    expect(lines[0]).toBe(
      'Data;Base;Caminho;Sucesso;Custo esperado (Ex);Custo real (Ex);Real/esperado;Currency usada;Patch dos dados;Notas'
    )
    expect(lines[1]).toMatch(
      /;Gold Ring;Essência \+ Exalt;sim;30;42,5;1,42;exalted x4, essence-x x1;1\.0\.0c;$/
    )
  })
})
