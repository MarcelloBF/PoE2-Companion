import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseItem, resolveMagicBase } from './itemParser'
import { ItemParseError } from './types'

const fixture = (name: string): string => readFileSync(join(__dirname, 'fixtures', name), 'utf8')

describe('parseItem: anel raro (cópia simples)', () => {
  const item = parseItem(fixture('provisional-rare-ring.txt'))

  it('lê cabeçalho, nível e requisitos', () => {
    expect(item.itemClass).toBe('Rings')
    expect(item.rarity).toBe('Rare')
    expect(item.name).toBe('Glyph Whorl')
    expect(item.baseType).toBe('Emerald Ring')
    expect(item.itemLevel).toBe(71)
    expect(item.requirements).toEqual({ level: 52 })
    expect(item.isAdvanced).toBe(false)
  })

  it('separa implicit e explicits com template e valores', () => {
    expect(item.implicits).toHaveLength(1)
    expect(item.implicits[0]).toMatchObject({
      template: '# to Accuracy Rating',
      values: [148],
      kind: 'implicit'
    })
    expect(item.explicits.map((m) => m.template)).toEqual([
      '# to maximum Life',
      '# to Intelligence',
      '#% to all Elemental Resistances',
      '#% to Fire Resistance'
    ])
    expect(item.explicits[3]!.values).toEqual([33])
  })
})

describe('parseItem: cópia avançada (Ctrl+Alt+C)', () => {
  const item = parseItem(fixture('provisional-rare-ring-advanced.txt'))

  it('marca como avançada e lê prefixo/sufixo, tier, nome e tags', () => {
    expect(item.isAdvanced).toBe(true)
    const life = item.explicits[0]!
    expect(life).toMatchObject({
      text: '+89 to maximum Life',
      template: '# to maximum Life',
      values: [89],
      affix: 'prefix',
      tier: 3,
      modName: 'Robust',
      tags: ['Life'],
      ranges: [{ min: 80, max: 99 }]
    })
    expect(item.explicits[3]).toMatchObject({ affix: 'suffix', modName: 'of the Volcano', values: [33] })
  })

  it('o implicit continua implicit', () => {
    expect(item.implicits[0]).toMatchObject({ values: [148], ranges: [{ min: 120, max: 160 }] })
    expect(item.explicits).toHaveLength(4)
  })

  it('dá o mesmo template que a cópia simples', () => {
    const simple = parseItem(fixture('provisional-rare-ring.txt'))
    expect(item.explicits.map((m) => m.template)).toEqual(simple.explicits.map((m) => m.template))
  })
})

describe('parseItem: armadura com runas, qualidade e corrompida', () => {
  const item = parseItem(fixture('provisional-rare-body-runes.txt'))

  it('lê qualidade, propriedades, soquetes e requisitos de atributo', () => {
    expect(item.quality).toBe(20)
    expect(item.properties['Armour']).toBe('612 (augmented)')
    expect(item.sockets).toBe(2)
    expect(item.requirements).toEqual({ level: 65, str: 121 })
  })

  it('separa mods de runa dos explicits', () => {
    expect(item.runeMods.map((m) => m.template)).toEqual(['#% to Fire Resistance', '#% to Cold Resistance'])
    expect(item.explicits).toHaveLength(4)
    expect(item.corrupted).toBe(true)
  })
})

describe('parseItem: único', () => {
  const item = parseItem(fixture('provisional-unique-temporalis.txt'))

  it('lê nome, base, mods e flavour text', () => {
    expect(item.rarity).toBe('Unique')
    expect(item.name).toBe('Temporalis')
    expect(item.baseType).toBe('Silk Robe')
    expect(item.explicits).toHaveLength(5)
    expect(item.explicits[4]).toMatchObject({ template: 'Skills have # seconds to Cooldown', values: [-1.5] })
    expect(item.flavourText).toContain('Time itself')
  })
})

describe('parseItem: currency em pilha', () => {
  const item = parseItem(fixture('provisional-currency-exalted.txt'))

  it('lê a pilha e não trata a descrição como mod', () => {
    expect(item.rarity).toBe('Currency')
    expect(item.baseType).toBe('Exalted Orb')
    expect(item.stackSize).toEqual({ current: 7, max: 20 })
    expect(item.explicits).toHaveLength(0)
    expect(item.flavourText).toContain('Augments a Rare item')
  })

  it('aceita separador de milhar na pilha', () => {
    const big = parseItem(
      'Item Class: Stackable Currency\nRarity: Currency\nOrb of Augmentation\n--------\nStack Size: 1,234/5,000'
    )
    expect(big.stackSize).toEqual({ current: 1234, max: 5000 })
  })
})

describe('parseItem: gema', () => {
  const item = parseItem(fixture('provisional-gem-fireball.txt'))

  it('lê nível da gema, tags e requisitos', () => {
    expect(item.rarity).toBe('Gem')
    expect(item.baseType).toBe('Fireball')
    expect(item.gemLevel).toBe(15)
    expect(item.properties['Tags']).toBe('Spell, AoE, Projectile, Fire')
    expect(item.requirements).toEqual({ level: 52, int: 89 })
    expect(item.corrupted).toBe(true)
    expect(item.explicits).toHaveLength(0)
  })
})

describe('parseItem: waystone', () => {
  const item = parseItem(fixture('provisional-waystone.txt'))

  it('lê o tier e os mods do mapa', () => {
    expect(item.waystoneTier).toBe(15)
    expect(item.properties['Item Rarity']).toBe('+34% (augmented)')
    expect(item.explicits).toHaveLength(3)
    expect(item.explicits[0]!.template).toBe('Area has patches of Ignited Ground')
  })
})

describe('parseItem: mágico e não identificado', () => {
  it('mágico tem uma linha de nome, e a base sai por resolveMagicBase', () => {
    const item = parseItem(fixture('provisional-magic-ring.txt'))
    expect(item.name).toBeUndefined()
    expect(item.typeLine).toBe('Hale Ruby Ring of the Volcano')
    expect(resolveMagicBase(item.typeLine, ['Ring', 'Ruby Ring', 'Gold Amulet'])).toBe('Ruby Ring')
    expect(item.explicits).toHaveLength(2)
  })

  it('não identificado: sem nome, sem explicits', () => {
    const item = parseItem(fixture('provisional-unidentified.txt'))
    expect(item.unidentified).toBe(true)
    expect(item.name).toBeUndefined()
    expect(item.baseType).toBe('Gold Amulet')
    expect(item.implicits).toHaveLength(1)
    expect(item.explicits).toHaveLength(0)
  })
})

describe('parseItem: entradas inválidas e variações', () => {
  it('rejeita texto que não é item', () => {
    expect(() => parseItem('olá mundo')).toThrow(ItemParseError)
  })

  it('aceita quebras de linha do Windows (\\r\\n)', () => {
    const item = parseItem(fixture('provisional-rare-ring.txt').replace(/\n/g, '\r\n'))
    expect(item.explicits).toHaveLength(4)
  })

  it('aceita o formato de requisitos em várias linhas', () => {
    const item = parseItem(
      'Item Class: Rings\nRarity: Normal\nIron Ring\n--------\nRequirements:\nLevel: 10\nDex: 20\n--------\nItem Level: 12'
    )
    expect(item.requirements).toEqual({ level: 10, dex: 20 })
  })
})
