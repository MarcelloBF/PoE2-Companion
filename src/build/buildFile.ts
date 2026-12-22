/**
 * Lê os arquivos .build do Build Planner do jogo
 * (Documents\My Games\Path of Exile 2\BuildPlanner\*.build).
 *
 * Formato oficial (pathofexile.com/developer/docs/game#buildplanner): um JSON com
 *   name, author, link, description, ascendancy,
 *   passives[]        (IDs da árvore, ex.: "strength89"),
 *   skills[]          ({ id: "Metadata/Items/Gems/SkillGemEarthquake", support_skills, additional_text }),
 *   inventory_slots[] ({ inventory_id: "Weapon1", additional_text, unique_name })
 *
 * Limitação importante: o arquivo NÃO tem os itens de verdade. Cada slot tem só
 * um texto livre escrito pelo autor ("Armadura de Força; prioridade: vida,
 * resistências"). O app mostra esse texto e, quando as linhas parecem mods
 * ("+67 to maximum Life"), também as usa na comparação. Também não há stats
 * calculados, então o painel de status precisa do PoB.
 */
import { toTemplate } from '../parser/modText'
import type { ItemMod, ParsedItem } from '../parser/types'
import { prettifyGemId } from './pobXml'
import type { BuildSkillGroup, BuildSlotItem, ImportedBuild } from './types'

/** IDs de slot do jogo -> nomes usados pelo PoB (e no resto do app). */
const SLOT_NAMES: Record<string, string> = {
  Weapon1: 'Weapon 1',
  Offhand1: 'Weapon 2',
  Weapon2: 'Weapon 1 Swap',
  Offhand2: 'Weapon 2 Swap',
  Helm1: 'Helmet',
  BodyArmour1: 'Body Armour',
  Gloves1: 'Gloves',
  Boots1: 'Boots',
  Amulet1: 'Amulet',
  Ring1: 'Ring 1',
  Ring2: 'Ring 2',
  Belt1: 'Belt',
  Flask1: 'Flask 1',
  Flask2: 'Flask 2'
}

type Entry = string | { id: string; additional_text?: string; support_skills?: Entry[] }

/** Remove a marcação de texto do jogo: "<red>{texto}" -> "texto". */
export function stripBuildMarkup(text: string): string {
  return text
    .replace(/\r/g, '')
    .replace(/<[^<>{}]*>\{/g, '')
    .replace(/[{}]/g, '')
}

const idOf = (e: Entry) => (typeof e === 'string' ? e : e.id)
const textOf = (e: Entry) => (typeof e === 'string' ? undefined : e.additional_text)

/** Linhas que parecem mods: têm número e não são títulos ("1. Increased Health"). */
function modsFromText(text: string): ItemMod[] {
  return text
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => /^[+-]?\d/.test(l) && !/^\d+\.\s/.test(l))
    .map((l) => {
      const { text: t, template, values } = toTemplate(l)
      return { text: t, template, values, kind: 'explicit' as const }
    })
}

export function parseBuildFile(json: string, fileName = 'build'): ImportedBuild {
  let data: Record<string, unknown>
  try {
    data = JSON.parse(json) as Record<string, unknown>
  } catch {
    throw new Error('Arquivo .build inválido (não é JSON).')
  }
  if (typeof data !== 'object' || data === null) throw new Error('Arquivo .build inválido.')

  const warnings = [
    'Arquivos do Build Planner não trazem os itens completos nem os stats calculados: use um código do Path of Building para o painel de status.'
  ]

  const skills: BuildSkillGroup[] = (Array.isArray(data['skills']) ? (data['skills'] as Entry[]) : []).map(
    (s) => {
      const supports = typeof s === 'string' ? [] : (s.support_skills ?? [])
      const note = textOf(s)
      return {
        enabled: true,
        note: note ? stripBuildMarkup(note) : undefined,
        gems: [
          { name: prettifyGemId(idOf(s)), enabled: true, support: false },
          ...supports.map((sup) => ({ name: prettifyGemId(idOf(sup)), enabled: true, support: true }))
        ]
      }
    }
  )

  const slots: BuildSlotItem[] = []
  for (const raw of Array.isArray(data['inventory_slots'])
    ? (data['inventory_slots'] as Record<string, unknown>[])
    : []) {
    const invId = String(raw['inventory_id'] ?? '')
    const slot = SLOT_NAMES[invId] ?? invId
    const note =
      typeof raw['additional_text'] === 'string' ? stripBuildMarkup(raw['additional_text']) : undefined
    const uniqueName = typeof raw['unique_name'] === 'string' ? raw['unique_name'] : undefined
    const mods = note ? modsFromText(note) : []
    let item: ParsedItem | undefined
    if (mods.length > 0 || uniqueName) {
      item = {
        itemClass: '',
        rarity: uniqueName ? 'Unique' : 'Rare',
        name: uniqueName,
        typeLine: uniqueName ?? '',
        baseType: '',
        requirements: {},
        properties: {},
        grantedSkills: [],
        implicits: [],
        explicits: mods,
        runeMods: [],
        enchants: [],
        corrupted: false,
        unidentified: false,
        mirrored: false,
        isAdvanced: false
      }
    }
    slots.push({ slot, item, note })
  }

  return {
    name: typeof data['name'] === 'string' && data['name'] ? data['name'] : fileName.replace(/\.build$/i, ''),
    ascendancy: typeof data['ascendancy'] === 'string' ? data['ascendancy'] : undefined,
    mainSkill: skills[0]?.gems[0]?.name,
    skills,
    slots,
    stats: {},
    notes: typeof data['description'] === 'string' ? stripBuildMarkup(data['description']) : undefined,
    source: 'buildplanner-file',
    warnings
  }
}
