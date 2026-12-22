import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parseBuildFile, stripBuildMarkup } from './buildFile'
import { decodePobCode, encodePobCode, parseBuildLink, PobCodeError, unsupportedLinkHelp } from './pobCode'
import { applyRanges, parsePobItem } from './pobItem'
import { parsePobXml, prettifyGemId } from './pobXml'

const fixture = (name: string) => readFileSync(join(__dirname, 'fixtures', name), 'utf8')

describe('código PoB (base64 + zlib)', () => {
  const xml = fixture('provisional-reference.xml')

  it('codifica e decodifica de volta o mesmo XML', () => {
    const code = encodePobCode(xml)
    expect(code).not.toMatch(/[+/]/) // base64 seguro para URL
    expect(decodePobCode(code)).toBe(xml)
  })

  it('aceita espaços e quebras de linha no código colado', () => {
    const code = encodePobCode(xml)
    expect(decodePobCode(`  ${code.slice(0, 20)}\n${code.slice(20)}  `)).toBe(xml)
  })

  it('dá mensagens claras para códigos inválidos', () => {
    expect(() => decodePobCode('')).toThrow(PobCodeError)
    expect(() => decodePobCode('não é código!')).toThrow(/caracteres inválidos/)
    expect(() => decodePobCode('abcdef')).toThrow(/descompactar/)
  })
})

describe('links', () => {
  it('reconhece pobb.in e monta o endereço que o PoB2 usa', () => {
    expect(parseBuildLink('https://pobb.in/AbC_12-x')).toEqual({
      site: 'pobbin',
      id: 'AbC_12-x',
      downloadUrl: 'https://pobb.in/pob/AbC_12-x'
    })
  })

  it('explica o que fazer com Mobalytics e poe.ninja', () => {
    expect(unsupportedLinkHelp('https://mobalytics.gg/poe-2/builds/x')).toMatch(/Build Planner Export/)
    expect(unsupportedLinkHelp('https://poe.ninja/poe2/builds/char/x')).toMatch(/não permite/)
    expect(parseBuildLink('https://poe.ninja/poe2/pob/abc')).toBeUndefined()
  })
})

describe('item no formato do PoB', () => {
  it('aplica {range:x} nas faixas', () => {
    expect(applyRanges('+(60-69) to maximum Life', 0.8)).toBe('+67 to maximum Life')
    expect(applyRanges('Skills have -(2-1.01) seconds', 0.5)).toBe('Skills have -1.51 seconds')
  })

  it('separa implicits (pelo "Implicits: N"), runas e explicits com prefixo/sufixo', () => {
    const item = parsePobItem(`Rarity: RARE
Gale Veil
Wrapped Cap
Item Level: 81
Quality: 20
Sockets: S
Rune: Glacial Rune
LevelReq: 70
Implicits: 1
{rune}+12% to Cold Resistance
{prefix}{range:1}+(100-120) to maximum Energy Shield
{suffix}+38% to Fire Resistance
Corrupted`)
    expect(item).toMatchObject({
      rarity: 'Rare',
      name: 'Gale Veil',
      baseType: 'Wrapped Cap',
      itemLevel: 81,
      quality: 20,
      sockets: 1,
      corrupted: true
    })
    expect(item.requirements.level).toBe(70)
    expect(item.runeMods.map((m) => m.template)).toEqual(['#% to Cold Resistance'])
    expect(item.explicits[0]).toMatchObject({
      template: '# to maximum Energy Shield',
      values: [120],
      affix: 'prefix'
    })
    expect(item.explicits[1]).toMatchObject({ affix: 'suffix', values: [38] })
  })

  it('respeita a variante selecionada de únicos', () => {
    const item = parsePobItem(`Rarity: UNIQUE
Algum Único
Gold Ring
Variant: Antigo
Variant: Atual
Selected Variant: 2
Implicits: 0
{variant:1}+10 to maximum Life
{variant:2}+50 to maximum Life
+10% to Fire Resistance`)
    expect(item.explicits.map((m) => m.values[0])).toEqual([50, 10])
  })
})

describe('parsePobXml', () => {
  const build = parsePobXml(fixture('provisional-reference.xml'), 'Referência')

  it('lê classe, ascendência, nível e skill principal', () => {
    expect(build).toMatchObject({
      className: 'Sorceress',
      ascendancy: 'Stormweaver',
      level: 90,
      mainSkill: 'Frostbolt'
    })
    expect(build.skills[0]!.gems.map((g) => g.support)).toEqual([false, true, true])
  })

  it('lê os stats calculados pelo PoB', () => {
    expect(build.stats['Life']).toBe(2100)
    expect(build.stats['FireResist']).toBe(75)
    expect(build.stats['ReqInt']).toBe(250)
  })

  it('lê os itens por slot, incluindo único com faixas e slot só com nota', () => {
    const ring = build.slots.find((s) => s.slot === 'Ring 1')!
    expect(ring.item?.implicits[0]).toMatchObject({ template: '#% to Cold Resistance', values: [25] })
    expect(ring.item?.explicits[0]).toMatchObject({ template: '# to maximum Life', values: [67] })
    const body = build.slots.find((s) => s.slot === 'Body Armour')!
    expect(body.item).toMatchObject({ rarity: 'Unique', name: 'Temporalis' })
    expect(body.item?.explicits[0]!.values).toEqual([125])
    expect(build.slots.find((s) => s.slot === 'Ring 2')).toMatchObject({
      note: 'Qualquer anel com vida e resistências'
    })
  })

  it('rejeita XML que não é do PoB', () => {
    expect(() => parsePobXml('<html></html>')).toThrow(/PathOfBuilding2/)
  })
})

describe('arquivo .build do Build Planner (exemplo oficial da GGG)', () => {
  const build = parseBuildFile(fixture('gge-example.build'))

  it('lê nome, ascendência e skills com nomes legíveis', () => {
    expect(build).toMatchObject({ name: 'Titan Warrior', ascendancy: 'Warrior1', mainSkill: 'Earthquake' })
    expect(build.skills[0]!.gems.map((g) => g.name)).toEqual(['Earthquake', 'Fast Forward', 'Aftershock'])
    expect(build.skills[0]!.note).toBe('Intended to be taken BEFORE BoneShatter')
  })

  it('mapeia os slots e extrai mods quando o texto tem mods', () => {
    expect(build.slots.map((s) => s.slot)).toEqual(['Weapon 1', 'Body Armour', 'Ring 1'])
    expect(build.slots[1]!.item).toBeUndefined() // só texto de prioridade
    expect(build.slots[1]!.note).toContain('Increased Health')
    expect(build.slots[2]!.item?.explicits.map((m) => m.template)).toEqual([
      '# to maximum Life',
      '#% to Fire Resistance'
    ])
  })

  it('avisa que não há stats', () => {
    expect(build.stats).toEqual({})
    expect(build.warnings[0]).toMatch(/Path of Building/)
  })

  it('tira a marcação de cores', () => {
    expect(stripBuildMarkup('<m>{<red>{Strength +5}}')).toBe('Strength +5')
  })
})

describe('prettifyGemId', () => {
  it('transforma IDs em nomes', () => {
    expect(prettifyGemId('Metadata/Items/Gems/SupportGemFastForward')).toBe('Fast Forward')
    expect(prettifyGemId('Metadata/Items/Gems/SupportGemBrutalityTwo')).toBe('Brutality Two')
  })
})
