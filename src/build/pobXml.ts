/**
 * Lê o XML do Path of Building 2 e devolve um `ImportedBuild`.
 *
 * Estrutura (conferida no código do PoB2: Build.lua, SkillsTab.lua, ItemsTab.lua):
 *
 *   <PathOfBuilding2>
 *     <Build level className ascendClassName mainSocketGroup>
 *       <PlayerStat stat="Life" value="1850"/> ...
 *     </Build>
 *     <Skills activeSkillSet="1">
 *       <SkillSet id="1">
 *         <Skill enabled mainActiveSkill label slot>
 *           <Gem nameSpec skillId gemId level quality enabled/>
 *     <Items activeItemSet="1">
 *       <Item id="1">texto do item no formato do PoB</Item>
 *       <ItemSet id="1"><Slot name="Ring 1" itemId="1"/></ItemSet>
 *     <Notes>...</Notes>
 */
import { XMLParser } from 'fast-xml-parser'
import { parsePobItem } from './pobItem'
import type { BuildGem, BuildSkillGroup, BuildSlotItem, ImportedBuild } from './types'

type Node = Record<string, unknown>

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@',
  textNodeName: '#text',
  // Estes elementos podem aparecer uma ou várias vezes: sempre como lista.
  isArray: (name) => ['PlayerStat', 'SkillSet', 'Skill', 'Gem', 'Item', 'ItemSet', 'Slot'].includes(name),
  parseAttributeValue: false,
  trimValues: false
})

const asList = (v: unknown): Node[] => (Array.isArray(v) ? (v as Node[]) : v ? [v as Node] : [])
const attr = (n: Node | undefined, name: string): string | undefined => {
  const v = n?.[`@${name}`]
  return v === undefined || v === '' ? undefined : String(v)
}
const num = (s: string | undefined): number | undefined => {
  if (s === undefined) return undefined
  const n = Number(s)
  return Number.isFinite(n) ? n : undefined
}

/** Slots de equipamento que interessam (ignora flasks/charms/swap no resumo principal). */
export const GEAR_SLOTS = [
  'Weapon 1',
  'Weapon 2',
  'Helmet',
  'Body Armour',
  'Gloves',
  'Boots',
  'Amulet',
  'Ring 1',
  'Ring 2',
  'Belt'
] as const

export function parsePobXml(xml: string, name = 'Build importada'): ImportedBuild {
  const doc = parser.parse(xml) as Node
  const root = (doc['PathOfBuilding2'] ?? doc['PathOfBuilding']) as Node | undefined
  if (!root) throw new Error('XML sem o elemento <PathOfBuilding2>.')
  const warnings: string[] = []
  if (!doc['PathOfBuilding2']) warnings.push('Este código parece ser do Path of Building do PoE1.')

  const build = root['Build'] as Node | undefined

  // Stats que o PoB calculou e salvou.
  const stats: Record<string, number> = {}
  for (const s of asList(build?.['PlayerStat'])) {
    const stat = attr(s, 'stat')
    const value = num(attr(s, 'value'))
    if (stat && value !== undefined) stats[stat] = value
  }

  // Skills do conjunto ativo.
  const skillsNode = root['Skills'] as Node | undefined
  const activeSkillSet = attr(skillsNode, 'activeSkillSet') ?? '1'
  const skillSets = asList(skillsNode?.['SkillSet'])
  const activeSet = skillSets.find((s) => attr(s, 'id') === activeSkillSet) ?? skillSets[0]
  // Builds antigas sem <SkillSet>: os <Skill> ficam direto em <Skills>.
  const skillNodes = activeSet ? asList(activeSet['Skill']) : asList(skillsNode?.['Skill'])
  const skills: BuildSkillGroup[] = skillNodes.map((s) => ({
    label: attr(s, 'label'),
    slot: attr(s, 'slot'),
    enabled: attr(s, 'enabled') !== 'false',
    gems: asList(s['Gem']).map(readGem)
  }))

  const mainIndex = (num(attr(build, 'mainSocketGroup')) ?? 1) - 1
  const mainGroup = skills[mainIndex]
  const mainSkill = mainGroup?.gems.find((g) => !g.support && g.enabled)?.name

  // Itens do conjunto ativo.
  const itemsNode = root['Items'] as Node | undefined
  const itemsById = new Map<string, string>()
  for (const it of asList(itemsNode?.['Item'])) {
    const id = attr(it, 'id')
    const text = typeof it['#text'] === 'string' ? (it['#text'] as string) : ''
    if (id) itemsById.set(id, text)
  }
  const activeItemSet = attr(itemsNode, 'activeItemSet') ?? '1'
  const itemSets = asList(itemsNode?.['ItemSet'])
  const activeItems = itemSets.find((s) => attr(s, 'id') === activeItemSet) ?? itemSets[0]
  // Builds antigas: <Slot> direto em <Items>.
  const slotNodes = activeItems ? asList(activeItems['Slot']) : asList(itemsNode?.['Slot'])

  const slots: BuildSlotItem[] = []
  for (const s of slotNodes) {
    const slot = attr(s, 'name')
    const itemId = attr(s, 'itemId')
    const note = attr(s, 'note')
    if (!slot) continue
    const raw = itemId && itemId !== '0' ? itemsById.get(itemId) : undefined
    if (!raw && !note) continue
    let item
    if (raw) {
      try {
        item = parsePobItem(raw)
      } catch {
        warnings.push(`Não consegui ler o item do slot ${slot}.`)
      }
    }
    slots.push({ slot, item, note })
  }

  const notesNode = root['Notes']
  const notes = typeof notesNode === 'string' ? notesNode.trim() : undefined

  return {
    name,
    className: attr(build, 'className'),
    ascendancy: attr(build, 'ascendClassName'),
    level: num(attr(build, 'level')),
    mainSkill,
    skills,
    slots,
    stats,
    notes: notes || undefined,
    source: 'pob-code',
    warnings
  }
}

function readGem(g: Node): BuildGem {
  const gemId = attr(g, 'gemId') ?? ''
  const skillId = attr(g, 'skillId') ?? ''
  const name = attr(g, 'nameSpec') ?? prettifyGemId(gemId || skillId)
  return {
    name,
    level: num(attr(g, 'level')),
    quality: num(attr(g, 'quality')),
    enabled: attr(g, 'enabled') !== 'false',
    support: /SupportGem|^Support/.test(gemId || skillId)
  }
}

/**
 * Transforma IDs de gema em nome legível:
 * "Metadata/Items/Gems/SkillGemFrostbolt" -> "Frostbolt",
 * "Metadata/Items/Gems/SupportGemFastForward" -> "Fast Forward".
 */
export function prettifyGemId(id: string): string {
  const last = id.split('/').pop() ?? id
  const bare = last.replace(/^(SkillGem|SupportGem|Support|SkillGemPlayer)/, '').replace(/Player$/, '')
  return bare
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1 $2')
    .replace(/([A-Za-z])(\d)/g, '$1 $2')
    .trim()
}
