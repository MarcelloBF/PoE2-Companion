import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { openDatabase } from '../services/db'
import { BuildStore } from './buildStore'
import { compareBuilds, findGaps, missingMods } from './compare'
import { encodePobCode } from './pobCode'
import { BuildImportError, importFromFile, importFromText } from './importer'
import { generateProfile, normalizeProfile } from './profile'
import { parsePobItem } from './pobItem'
import { parsePobXml } from './pobXml'

const fixture = (name: string) => readFileSync(join(__dirname, 'fixtures', name), 'utf8')
const reference = parsePobXml(fixture('provisional-reference.xml'), 'Referência')
const character = parsePobXml(fixture('provisional-character.xml'), 'Meu personagem')

describe('compareBuilds', () => {
  const cmp = compareBuilds(reference, character)

  it('compara stats do PoB usando o cap de 75% nas resistências', () => {
    const fire = cmp.stats.find((s) => s.key === 'FireResist')!
    expect(fire).toMatchObject({ reference: 75, character: 52, target: 75, status: 'low' })
    const cold = cmp.stats.find((s) => s.key === 'ColdResist')!
    expect(cold.status).toBe('ok')
    expect(cmp.stats.find((s) => s.key === 'Armour')).toBeUndefined() // zero nas duas
  })

  it('compara os slots', () => {
    const bySlot = Object.fromEntries(cmp.slots.map((s) => [s.slot, s]))
    expect(bySlot['Body Armour']!.status).toBe('empty')
    expect(bySlot['Amulet']!.status).toBe('empty')
    expect(bySlot['Ring 2']!.status).toBe('note-only')
    expect(bySlot['Ring 1']!.status).toBe('missing-mods')
    expect(bySlot['Ring 1']!.missingMods.map((m) => m.template)).toEqual([
      '# to maximum Life',
      '# to maximum Energy Shield',
      '#% to Fire Resistance',
      '#% to Lightning Resistance',
      '# to Intelligence'
    ])
  })

  it('ordena "o que falta" por gravidade: resistências e atributos primeiro', () => {
    const titles = cmp.gaps.map((g) => g.title)
    expect(titles[0]).toBe('Resistência a fogo: 52% (faltam 23%)')
    expect(titles).toContain('Destreza: 45 de 58 exigidos (faltam 13)')
    expect(titles).toContain('Resistência a raio: 68% (faltam 7%)')
    expect(titles).toContain('Frostbolt: nível 17 (referência: 20)')
    expect(titles).toContain('Frostbolt: faltam suportes — Cold Penetration')
    expect(cmp.gaps.find((g) => g.kind === 'resist')!.source).toBe('pob')
    expect(cmp.gaps.find((g) => g.kind === 'slot')!.source).toBe('estimate')
  })

  it('funciona só com o personagem (sem referência)', () => {
    const gaps = findGaps(undefined, character)
    expect(gaps.every((g) => g.kind === 'resist' || g.kind === 'attribute')).toBe(true)
  })
})

describe('missingMods', () => {
  it('ignora mods que já estão em pelo menos 80% do valor', () => {
    const ref = parsePobItem(
      'Rarity: RARE\nA\nGold Ring\nImplicits: 0\n+100 to maximum Life\n+40% to Fire Resistance'
    )
    const mine = parsePobItem(
      'Rarity: RARE\nB\nGold Ring\nImplicits: 0\n+85 to maximum Life\n+20% to Fire Resistance'
    )
    expect(missingMods(ref, mine)).toEqual([
      {
        template: '#% to Fire Resistance',
        text: '+40% to Fire Resistance',
        referenceValue: 40,
        characterValue: 20
      }
    ])
  })
})

describe('generateProfile', () => {
  it('gera pesos a partir dos itens da referência', () => {
    const p = generateProfile(reference, 1, (t) => `pt:${t}`, 1000)
    const es = p.weights.find((w) => w.template === '# to maximum Energy Shield')!
    expect(es.weight).toBe(2) // referência tem mais ES que vida
    const life = p.weights.find((w) => w.template === '# to maximum Life')!
    expect(life.weight).toBe(1.5) // vida aparece em 4 slots
    expect(p.weights.find((w) => w.template === '#% to Fire Resistance')!.cap).toBe(75)
    expect(p.weights[0]!.label).toBe('pt:# to maximum Energy Shield')
    expect(p.edited).toBe(false)
  })

  it('normaliza edições do usuário', () => {
    const p = normalizeProfile(
      {
        buildId: 1,
        buildName: 'x',
        edited: false,
        updatedAt: 0,
        weights: [
          { template: 'a', label: '', weight: 99 },
          { template: 'a', label: 'dup', weight: 1 },
          { template: 'b', label: 'B', weight: -3, cap: 75 }
        ]
      },
      5
    )
    expect(p.weights).toEqual([
      { template: 'a', label: 'a', weight: 10 },
      { template: 'b', label: 'B', weight: 0, cap: 75 }
    ])
    expect(p).toMatchObject({ edited: true, updatedAt: 5 })
  })
})

describe('importer', () => {
  const deps = { fetchText: async () => encodePobCode(fixture('provisional-reference.xml')) }

  it('importa código colado e dá um nome a partir da skill + ascendência', async () => {
    const build = await importFromText(encodePobCode(fixture('provisional-reference.xml')), deps)
    expect(build).toMatchObject({ name: 'Frostbolt Stormweaver', source: 'pob-code' })
  })

  it('importa link do pobb.in', async () => {
    let asked = ''
    const build = await importFromText('https://pobb.in/abc123', {
      fetchText: async (url) => ((asked = url), deps.fetchText())
    })
    expect(asked).toBe('https://pobb.in/pob/abc123')
    expect(build.source).toBe('pobbin')
  })

  it('recusa links de sites que não lemos, explicando o caminho', async () => {
    await expect(importFromText('https://mobalytics.gg/poe-2/builds/abc', deps)).rejects.toBeInstanceOf(
      BuildImportError
    )
  })

  it('importa arquivo .build', () => {
    expect(importFromFile('titan.build', fixture('gge-example.build')).source).toBe('buildplanner-file')
  })
})

describe('BuildStore', () => {
  it('salva, mantém uma build ativa por papel e guarda o perfil', () => {
    const store = new BuildStore(openDatabase(':memory:'))
    const a = store.save('reference', reference, 1)
    const b = store.save('reference', { ...reference, name: 'Outra' }, 2)
    store.save('character', character, 3)
    expect(store.info(a.id)!.active).toBe(false)
    expect(store.active('reference')!.build.name).toBe('Outra')
    store.setActive(a.id)
    expect(store.active('reference')!.id).toBe(a.id)
    expect(store.list().map((x) => x.name)).toEqual(['Meu personagem', 'Outra', 'Referência'])

    const profile = generateProfile(reference, a.id)
    store.saveProfile(a.id, profile)
    expect(store.getProfile(a.id)!.weights.length).toBe(profile.weights.length)

    store.remove(b.id)
    expect(store.list()).toHaveLength(2)
  })
})
