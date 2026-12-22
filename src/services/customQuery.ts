/**
 * Filtros que o usuário marca, desmarca e ajusta no resultado do price check.
 *
 * Na busca automática o item pode não ter um dos mods; aqui não: tudo que está marcado é
 * obrigatório, e o que está desmarcado não entra. Cada busca é um clique do usuário.
 */
import type { ParsedItem } from '../parser/types'
import type { EditableFilter, FilterChoice } from '../shared/price'
import type { BuiltQuery } from './rareQuery'
import type { TradeQuery } from './trade'

/** Filtros do item que têm valor mínimo -> onde ficam na API do trade. */
const ITEM_FILTERS: Record<string, { group: string; key: string }> = {
  ilvl: { group: 'type_filters', key: 'ilvl' },
  quality: { group: 'type_filters', key: 'quality' },
  sockets: { group: 'equipment_filters', key: 'rune_sockets' },
  dps: { group: 'equipment_filters', key: 'dps' },
  pdps: { group: 'equipment_filters', key: 'pdps' },
  edps: { group: 'equipment_filters', key: 'edps' },
  ar: { group: 'equipment_filters', key: 'ar' },
  ev: { group: 'equipment_filters', key: 'ev' },
  es: { group: 'equipment_filters', key: 'es' },
  block: { group: 'equipment_filters', key: 'block' },
  spirit: { group: 'equipment_filters', key: 'spirit' }
}

/** Nome da linha no texto do jogo -> filtro e nome em português. */
const DEFENCES: Array<{ id: string; label: string; props: string[] }> = [
  { id: 'ar', label: 'Armadura total', props: ['Armour'] },
  { id: 'ev', label: 'Evasão total', props: ['Evasion Rating', 'Evasion'] },
  { id: 'es', label: 'Escudo de energia total', props: ['Energy Shield'] },
  { id: 'block', label: 'Chance de bloqueio', props: ['Block chance', 'Block Chance'] },
  { id: 'spirit', label: 'Espírito', props: ['Spirit'] }
]

const ELEMENTAL_LINES = ['Elemental Damage', 'Fire Damage', 'Cold Damage', 'Lightning Damage']

/** Soma as médias de todas as faixas da linha ("10-20 (fire), 1-49 (lightning)" -> 40). */
function averageDamage(text: string | undefined): number {
  const clean = (text ?? '').replace(/(\d),(?=\d{3})/g, '$1') // "1,250" -> "1250"
  let sum = 0
  for (const m of clean.matchAll(/(\d+)\s*[-–]\s*(\d+)/g)) sum += (Number(m[1]) + Number(m[2])) / 2
  return sum
}

export function weaponDps(
  item: Pick<ParsedItem, 'properties'>
): { total: number; physical: number; elemental: number } | undefined {
  const p = item.properties
  const aps = Number.parseFloat(p['Attacks per Second'] ?? '')
  if (!(aps > 0)) return undefined
  const physical = averageDamage(p['Physical Damage']) * aps
  const elemental = ELEMENTAL_LINES.reduce((s, k) => s + averageDamage(p[k]), 0) * aps
  const total = physical + elemental + averageDamage(p['Chaos Damage']) * aps
  return total > 0 ? { total, physical, elemental } : undefined
}

/** Lista para a tela: mods marcados (com o mínimo da busca atual) e filtros do item desmarcados. */
export function editableFilters(item: ParsedItem, built: BuiltQuery, percent: number): EditableFilter[] {
  const list: EditableFilter[] = built.filters.map((f, i) => ({
    id: `mod:${i}`,
    group: 'mod',
    label: f.name,
    value: f.value,
    min: f.min,
    enabled: true
  }))
  const add = (id: string, label: string, value?: number, min = value) =>
    list.push({ id, group: 'item', label, value, min, enabled: false })
  const scaled = (id: string, label: string, value: number) => {
    const v = Math.round(value)
    if (v > 0) add(id, label, v, Math.floor((v * percent) / 100))
  }

  const dps = weaponDps(item)
  if (dps) {
    scaled('dps', 'DPS total', dps.total)
    if (dps.physical > 0 && dps.physical < dps.total) scaled('pdps', 'DPS físico', dps.physical)
    if (dps.elemental > 0 && dps.elemental < dps.total) scaled('edps', 'DPS elemental', dps.elemental)
  }
  for (const d of DEFENCES) {
    const raw = d.props.map((p) => item.properties[p]).find((v) => v !== undefined)
    const value = Number.parseFloat((raw ?? '').replace(/,/g, ''))
    if (value > 0) scaled(d.id, d.label, value)
  }
  // Buscas por tipo (sem mods) já exigem a base.
  if (built.filters.length > 0 && item.baseType) add('base', `Mesma base (${item.baseType})`)
  if (item.itemLevel) add('ilvl', 'Item level', item.itemLevel)
  if (item.quality) add('quality', 'Qualidade', item.quality)
  if (item.sockets) add('sockets', 'Soquetes', item.sockets)
  add('corrupted', item.corrupted ? 'Corrompido' : 'Não corrompido')
  return list
}

/** Aplica o que o usuário escolheu. O que ele não mexeu fica como estava. */
export function applyChoices(list: EditableFilter[], choices: FilterChoice[]): EditableFilter[] {
  const byId = new Map(choices.map((c) => [c.id, c]))
  return list.map((f) => {
    const c = byId.get(f.id)
    if (!c) return f
    const min = Number.isFinite(c.min) ? Math.max(0, c.min!) : undefined
    return { ...f, enabled: c.enabled === true, min }
  })
}

/** Monta a busca só com o que está marcado. `base` é a busca automática do mesmo item. */
export function buildCustomQuery(base: BuiltQuery, list: EditableFilter[]): BuiltQuery {
  const query: TradeQuery = structuredClone(base.query)
  const on = list.filter((f) => f.enabled)
  const filters = (query.query.filters ??= {})
  const put = (group: string, key: string, value: unknown) => {
    ;(filters[group] ??= { filters: {} }).filters[key] = value
  }

  const chosen = base.filters.flatMap((f, i) => {
    const edit = on.find((e) => e.id === `mod:${i}`)
    return edit ? [{ ...f, min: edit.min }] : []
  })
  if (base.filters.length > 0) {
    query.query.stats = [
      {
        type: 'and',
        filters: chosen.map((f) => ({
          id: f.statId,
          ...(f.min === undefined ? {} : { value: { min: f.min } })
        }))
      }
    ]
    delete query.query.type
  }

  for (const f of on) {
    if (f.id === 'base') query.query.type = base.baseType
    else if (f.id === 'corrupted')
      put('misc_filters', 'corrupted', { option: f.label === 'Corrompido' ? 'true' : 'false' })
    else {
      const target = ITEM_FILTERS[f.id]
      if (target && f.min !== undefined) put(target.group, target.key, { min: f.min })
    }
  }
  return {
    ...base,
    query,
    filters: chosen,
    description: `Busca personalizada: ${on.length} filtro(s) marcados, todos obrigatórios`,
    relaxLevel: undefined,
    relaxNote: undefined
  }
}
