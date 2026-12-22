/**
 * Importador da poe2wiki (API Cargo) -> mods.json.
 *
 * Duas partes:
 *  - buscar (cargoQueryAll): páginas de 500 linhas com pausa entre as requisições;
 *  - montar (buildModsFile): transforma as linhas da wiki no formato do app. Pura e testada.
 *
 * Só usa a API pública da wiki (regra 6). Os pesos da wiki são 0/1 (pode ou não
 * aparecer); o peso "de verdade" é estimativa (ver shared/crafting.ts).
 */
import type {
  CraftBase,
  CraftMod,
  EssenceData,
  EssenceMode,
  EssenceOutcome,
  ModsFile
} from '../shared/crafting'

export const WIKI_API = 'https://www.poe2wiki.net/w/api.php'

/** Classes de item que podem ser craftadas (as que têm base normal na wiki). */
export const CRAFTABLE_CLASSES = [
  'Amulet',
  'Belt',
  'Body Armour',
  'Boots',
  'Bow',
  'Buckler',
  'Crossbow',
  'Dagger',
  'Flail',
  'Focus',
  'Gloves',
  'Helmet',
  'One Hand Axe',
  'One Hand Mace',
  'One Hand Sword',
  'Quiver',
  'Ring',
  'Sceptre',
  'Shield',
  'Spear',
  'Staff',
  'Talisman',
  'TrapTool',
  'Two Hand Axe',
  'Two Hand Mace',
  'Two Hand Sword',
  'Wand',
  'Warstaff'
]

const ONE_HAND_MELEE = ['One Hand Axe', 'One Hand Mace', 'One Hand Sword', 'Dagger', 'Flail', 'Spear']
const TWO_HAND_MELEE = ['Two Hand Axe', 'Two Hand Mace', 'Two Hand Sword', 'Warstaff', 'Talisman']
const ARMOUR = ['Body Armour', 'Helmet', 'Gloves', 'Boots', 'Shield', 'Buckler']

/** Categoria do texto das essências -> classes de item. */
export const ESSENCE_CATEGORIES: Record<string, string[]> = {
  'one handed melee weapon': ONE_HAND_MELEE,
  'two handed melee weapon': TWO_HAND_MELEE,
  'melee weapon': [...ONE_HAND_MELEE, ...TWO_HAND_MELEE],
  'martial weapon': [...ONE_HAND_MELEE, ...TWO_HAND_MELEE, 'Bow', 'Crossbow'],
  weapon: [...ONE_HAND_MELEE, ...TWO_HAND_MELEE, 'Bow', 'Crossbow', 'Wand', 'Staff', 'Sceptre', 'TrapTool'],
  bow: ['Bow'],
  crossbow: ['Crossbow'],
  'ranged weapon': ['Bow', 'Crossbow'],
  trap: ['TrapTool'],
  focus: ['Focus'],
  wand: ['Wand'],
  staff: ['Staff'],
  sceptre: ['Sceptre'],
  quiver: ['Quiver'],
  shield: ['Shield', 'Buckler'],
  talisman: ['Talisman'],
  armour: ARMOUR,
  'body armour': ['Body Armour'],
  helmet: ['Helmet'],
  gloves: ['Gloves'],
  boots: ['Boots'],
  jewellery: ['Ring', 'Amulet'],
  ring: ['Ring'],
  amulet: ['Amulet'],
  belt: ['Belt'],
  equipment: CRAFTABLE_CLASSES
}

// ---------- Busca ----------

export type Fetcher = (url: string) => Promise<unknown>

export interface CargoParams {
  tables: string
  fields: string
  where?: string
  join_on?: string
  order_by?: string
}

/** Busca todas as páginas de uma consulta Cargo (500 por vez, com pausa entre elas). */
export async function cargoQueryAll(
  fetcher: Fetcher,
  params: CargoParams,
  opts: {
    pageSize?: number
    pauseMs?: number
    /** Para depois de juntar este número de linhas. */
    maxRows?: number
    sleep?: (ms: number) => Promise<void>
    onPage?: (n: number) => void
  } = {}
): Promise<Array<Record<string, string | null>>> {
  const pageSize = opts.pageSize ?? 500
  const pauseMs = opts.pauseMs ?? 1500
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)))
  const rows: Array<Record<string, string | null>> = []
  for (let offset = 0; ; offset += pageSize) {
    const q = new URLSearchParams({
      action: 'cargoquery',
      format: 'json',
      limit: String(pageSize),
      offset: String(offset)
    })
    for (const [k, v] of Object.entries(params)) if (v) q.set(k, v)
    const body = (await fetcher(`${WIKI_API}?${q.toString()}`)) as {
      cargoquery?: Array<{ title: Record<string, string | null> }>
      error?: { info?: string }
    }
    if (body.error) throw new Error(`poe2wiki: ${body.error.info ?? 'erro na consulta'}`)
    const page = (body.cargoquery ?? []).map((r) => r.title)
    rows.push(...page)
    opts.onPage?.(rows.length)
    if (page.length < pageSize || (opts.maxRows !== undefined && rows.length >= opts.maxRows)) break
    await sleep(pauseMs)
  }
  return rows
}

// ---------- Montagem ----------

const num = (v: string | null | undefined, fallback = 0): number => {
  const n = Number(v)
  return Number.isFinite(n) ? n : fallback
}
const list = (v: string | null | undefined): string[] =>
  (v ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)

/** Tira marcação da wiki: [[link|texto]], <br>, entidades HTML. */
export function cleanWikiText(s: string | null | undefined): string {
  return (s ?? '')
    .replace(/&lt;br\s*\/?&gt;|<br\s*\/?>/gi, '\n')
    .replace(/\[\[([^|\]]*\|)?([^\]]*)\]\]/g, '$2')
    .replace(/&#0?39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .trim()
}

export interface WikiRows {
  mods: Array<Record<string, string | null>>
  stats: Array<Record<string, string | null>>
  weights: Array<Record<string, string | null>>
  bases: Array<Record<string, string | null>>
  essences: Array<Record<string, string | null>>
  version?: Record<string, string | null>
}

export function buildModsFile(rows: WikiRows, importedAt: string): ModsFile {
  const statsByPage = new Map<string, CraftMod['stats']>()
  for (const r of rows.stats) {
    if (!r['page'] || !r['stat']) continue
    const l = statsByPage.get(r['page']) ?? []
    l.push({ id: r['stat'], min: num(r['min']), max: num(r['max']) })
    statsByPage.set(r['page'], l)
  }
  const spawnByPage = new Map<string, Array<{ ordinal: number; tag: string; weight: number }>>()
  for (const r of rows.weights) {
    if (!r['page'] || !r['tag']) continue
    const l = spawnByPage.get(r['page']) ?? []
    l.push({ ordinal: num(r['ordinal']), tag: r['tag'], weight: num(r['value']) })
    spawnByPage.set(r['page'], l)
  }

  const mods: CraftMod[] = []
  for (const r of rows.mods) {
    const gen = num(r['generation type'])
    if (gen !== 1 && gen !== 2) continue
    const page = r['page'] ?? ''
    const id = r['id'] ?? ''
    if (!id) continue
    mods.push({
      id,
      name: r['name'] ?? '',
      affix: gen === 1 ? 'prefix' : 'suffix',
      family: r['mod type'] || list(r['mod groups'])[0] || id,
      groups: list(r['mod groups']),
      level: num(r['required level'], 1),
      text: cleanWikiText(r['stat text raw']).replace(/\n/g, ' / '),
      tags: list(r['tags']),
      stats: statsByPage.get(page) ?? [],
      spawn: (spawnByPage.get(page) ?? [])
        .sort((a, b) => a.ordinal - b.ordinal)
        .map(({ tag, weight }) => ({ tag, weight }))
    })
  }
  mods.sort((a, b) => a.family.localeCompare(b.family) || a.level - b.level || a.id.localeCompare(b.id))

  const seenBase = new Set<string>()
  const bases: CraftBase[] = []
  for (const r of rows.bases) {
    const name = r['name']
    if (!name || seenBase.has(name)) continue
    seenBase.add(name)
    bases.push({
      name,
      itemClass: r['class id'] ?? '',
      tags: list(r['tags']),
      dropLevel: num(r['drop level'], 1)
    })
  }
  bases.sort((a, b) => a.itemClass.localeCompare(b.itemClass) || a.dropLevel - b.dropLevel)

  const byText = new Map<string, string>()
  for (const m of mods) if (!byText.has(m.text)) byText.set(m.text, m.id)
  const essences = rows.essences
    .map((r) => parseEssence(r['name'] ?? '', r['description'] ?? '', byText))
    .filter((e): e is EssenceData => !!e)
    .sort((a, b) => a.name.localeCompare(b.name))

  const v = rows.version
  return {
    dataVersion: {
      patch: v?.['version'] ?? 'desconhecida',
      patchDate: (v?.['release date'] ?? '').slice(0, 10),
      importedAt,
      source: 'poe2wiki.net (API Cargo: mods, mod_stats, mod_spawn_weights, items, versions)'
    },
    mods,
    bases,
    essences
  }
}

/** Lê a descrição de uma essência ("Upgrades a Magic item... <br>Armour: +(21-25)% to Fire Resistance"). */
export function parseEssence(
  name: string,
  description: string,
  modIdByText: Map<string, string>
): EssenceData | undefined {
  const lines = cleanWikiText(description)
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
  const head = lines[0]?.toLowerCase() ?? ''
  let mode: EssenceMode
  if (head.startsWith('upgrades a magic item')) mode = 'magicToRare'
  else if (head.startsWith('removes a random modifier')) mode = 'rareReplace'
  else return undefined

  const outcomes: EssenceOutcome[] = []
  for (const line of lines.slice(1)) {
    const i = line.indexOf(': ')
    if (i < 0) continue
    const appliesTo = line.slice(0, i)
    const text = line.slice(i + 2)
    const itemClasses = [
      ...new Set(
        appliesTo
          .split(/,\s*|\s+or\s+/)
          .map((c) => ESSENCE_CATEGORIES[c.trim().toLowerCase()] ?? [])
          .flat()
      )
    ]
    const modId = modIdByText.get(text)
    outcomes.push(modId ? { appliesTo, itemClasses, text, modId } : { appliesTo, itemClasses, text })
  }

  const grade: EssenceData['grade'] = name.startsWith('Lesser ')
    ? 'lesser'
    : name.startsWith('Greater ')
      ? 'greater'
      : name.startsWith('Perfect ')
        ? 'perfect'
        : mode === 'rareReplace'
          ? 'special'
          : 'normal'
  return { name, grade, mode, outcomes }
}

/** As consultas que o importador faz (mesmas da consulta de teste mostrada ao usuário). */
export const IMPORT_QUERIES = {
  mods: {
    tables: 'mods',
    fields:
      'mods._pageName=page,mods.id,mods.name,mods.mod_groups,mods.mod_type,mods.generation_type,mods.required_level,mods.stat_text_raw,mods.tags',
    where: 'mods.domain=1 AND mods.generation_type IN (1,2)',
    order_by: 'mods._pageName'
  },
  stats: {
    tables: 'mods,mod_stats',
    join_on: 'mods._pageID=mod_stats._pageID',
    fields: 'mods._pageName=page,mod_stats.id=stat,mod_stats.min,mod_stats.max',
    where: 'mods.domain=1 AND mods.generation_type IN (1,2)',
    order_by: 'mods._pageName'
  },
  weights: {
    tables: 'mods,mod_spawn_weights',
    join_on: 'mods._pageID=mod_spawn_weights._pageID',
    fields: 'mods._pageName=page,mod_spawn_weights.ordinal,mod_spawn_weights.tag,mod_spawn_weights.value',
    where: 'mods.domain=1 AND mods.generation_type IN (1,2)',
    order_by: 'mods._pageName'
  },
  bases: {
    tables: 'items',
    fields: 'items.name,items.class_id,items.tags,items.drop_level',
    where: `items.rarity_id='normal' AND items.drop_enabled=1 AND items.class_id IN (${CRAFTABLE_CLASSES.map((c) => `'${c}'`).join(',')})`,
    order_by: 'items.name'
  },
  essences: {
    tables: 'items',
    fields: 'items.name,items.description',
    where: "items.class_id='StackableCurrency' AND items.drop_enabled=1 AND items.name LIKE '%Essence%'",
    order_by: 'items.name'
  },
  version: {
    tables: 'versions',
    fields: 'versions.version,versions.release_date',
    order_by: 'versions.release_date DESC'
  }
} satisfies Record<string, CargoParams>
