/**
 * Painel de status e "o que falta": compara o meu personagem com a build de referência.
 *
 * De onde vêm os números (regra 9 do projeto):
 *  - Os stats (vida, resistências, DPS...) são os que o próprio Path of Building
 *    calculou e salvou dentro do código importado -> "Calculado pelo Path of Building".
 *  - A comparação de mods item a item é só uma soma dos valores escritos nos itens
 *    -> "estimativa aproximada" (não considera árvore, auras, multiplicadores...).
 *
 * Tudo aqui é puro (sem rede): o custo de cada item é estimado depois, sob demanda,
 * para não gastar buscas do trade sem o usuário pedir.
 */
import type { ItemMod, ParsedItem } from '../parser/types'
import type {
  BuildComparison,
  BuildSummary,
  ComparedStat,
  Gap,
  MissingMod,
  SlotComparison
} from '../shared/build'
import { slotLabel } from '../shared/build'
import type { ImportedBuild } from './types'

/** Resistência elemental máxima padrão no PoE2. */
export const RES_CAP = 75

interface StatDef {
  key: string
  label: string
  unit?: '%'
  /** Resistência: a meta é o cap, não o valor da referência. */
  cap?: number
  group: 'defesa' | 'resistência' | 'atributo' | 'ataque'
}

export const STAT_DEFS: StatDef[] = [
  { key: 'Life', label: 'Vida', group: 'defesa' },
  { key: 'EnergyShield', label: 'Escudo de energia', group: 'defesa' },
  { key: 'Mana', label: 'Mana', group: 'defesa' },
  { key: 'Spirit', label: 'Espírito', group: 'defesa' },
  { key: 'Armour', label: 'Armadura', group: 'defesa' },
  { key: 'Evasion', label: 'Evasão', group: 'defesa' },
  { key: 'TotalEHP', label: 'Vida efetiva (EHP)', group: 'defesa' },
  { key: 'FireResist', label: 'Resistência a fogo', unit: '%', cap: RES_CAP, group: 'resistência' },
  { key: 'ColdResist', label: 'Resistência a frio', unit: '%', cap: RES_CAP, group: 'resistência' },
  { key: 'LightningResist', label: 'Resistência a raio', unit: '%', cap: RES_CAP, group: 'resistência' },
  { key: 'ChaosResist', label: 'Resistência a caos', unit: '%', group: 'resistência' },
  { key: 'Str', label: 'Força', group: 'atributo' },
  { key: 'Dex', label: 'Destreza', group: 'atributo' },
  { key: 'Int', label: 'Inteligência', group: 'atributo' },
  { key: 'CombinedDPS', label: 'DPS total', group: 'ataque' },
  { key: 'CritChance', label: 'Chance de crítico', unit: '%', group: 'ataque' }
]

const ATTRIBUTES = [
  { key: 'Str', req: 'ReqStr', label: 'Força' },
  { key: 'Dex', req: 'ReqDex', label: 'Destreza' },
  { key: 'Int', req: 'ReqInt', label: 'Inteligência' }
] as const

/** Slots de equipamento que entram na comparação item a item. */
export const COMPARED_SLOTS = [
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
]

export function summarize(build: ImportedBuild): BuildSummary {
  return {
    name: build.name,
    className: build.className,
    ascendancy: build.ascendancy,
    level: build.level,
    mainSkill: build.mainSkill,
    hasStats: Object.keys(build.stats).length > 0,
    source: build.source
  }
}

/** Valor de DPS: o PoB salva CombinedDPS na maioria das builds; senão TotalDPS/FullDPS. */
function dpsOf(stats: Record<string, number>): number | undefined {
  return stats['CombinedDPS'] ?? stats['FullDPS'] ?? stats['TotalDPS']
}

function statValue(stats: Record<string, number>, key: string): number | undefined {
  return key === 'CombinedDPS' ? dpsOf(stats) : stats[key]
}

export function compareStats(
  reference: ImportedBuild | undefined,
  character: ImportedBuild | undefined
): ComparedStat[] {
  const rows: ComparedStat[] = []
  for (const def of STAT_DEFS) {
    const ref = reference ? statValue(reference.stats, def.key) : undefined
    const mine = character ? statValue(character.stats, def.key) : undefined
    if (ref === undefined && mine === undefined) continue
    // Armadura/evasão zeradas nas duas builds só poluem a tabela.
    if (!ref && !mine) continue
    const target = def.cap ?? ref
    let status: ComparedStat['status'] = 'unknown'
    if (mine !== undefined && target !== undefined) {
      if (mine >= target) status = 'ok'
      else if (mine >= target * 0.8) status = 'close'
      else status = 'low'
    }
    rows.push({
      key: def.key,
      label: def.label,
      unit: def.unit,
      group: def.group,
      reference: ref,
      character: mine,
      target,
      status
    })
  }
  return rows
}

/** Soma os valores de cada "tipo" de mod (template) num item. Usa o 1º número do mod. */
export function modTotals(item: ParsedItem | undefined): Map<string, { total: number; text: string }> {
  const totals = new Map<string, { total: number; text: string }>()
  if (!item) return totals
  const mods: ItemMod[] = [...item.implicits, ...item.explicits, ...item.runeMods, ...item.enchants]
  for (const mod of mods) {
    const value = mod.values.length > 1 ? (mod.values[0]! + mod.values[1]!) / 2 : (mod.values[0] ?? 1)
    const prev = totals.get(mod.template)
    totals.set(mod.template, { total: (prev?.total ?? 0) + value, text: prev?.text ?? mod.text })
  }
  return totals
}

/** Mods da referência que faltam (ou estão bem abaixo, < 80%) no meu item. */
export function missingMods(reference: ParsedItem | undefined, mine: ParsedItem | undefined): MissingMod[] {
  const ref = modTotals(reference)
  const have = modTotals(mine)
  const out: MissingMod[] = []
  for (const [template, { total, text }] of ref) {
    const current = have.get(template)?.total ?? 0
    if (total > 0 ? current >= total * 0.8 : current <= total * 0.8) continue
    out.push({ template, text, referenceValue: total, characterValue: current || undefined })
  }
  return out
}

function itemLabel(item: ParsedItem | undefined): string | undefined {
  if (!item) return undefined
  return item.name ? `${item.name} (${item.baseType})` : item.typeLine || item.baseType || undefined
}

export function compareSlots(
  reference: ImportedBuild,
  character: ImportedBuild | undefined
): SlotComparison[] {
  const result: SlotComparison[] = []
  for (const slot of COMPARED_SLOTS) {
    const ref = reference.slots.find((s) => s.slot === slot)
    if (!ref) continue
    const mine = character?.slots.find((s) => s.slot === slot)
    const refItem = ref.item
    const myItem = mine?.item
    const sameUnique =
      refItem?.rarity === 'Unique' &&
      myItem?.rarity === 'Unique' &&
      !!refItem.name &&
      refItem.name === myItem.name
    const missing = refItem && refItem.rarity !== 'Unique' ? missingMods(refItem, myItem) : []
    let status: SlotComparison['status']
    if (!refItem) status = 'note-only'
    else if (!myItem) status = 'empty'
    else if (refItem.rarity === 'Unique') status = sameUnique ? 'ok' : 'different-unique'
    else status = missing.length === 0 ? 'ok' : 'missing-mods'
    result.push({
      slot,
      referenceItem: itemLabel(refItem),
      referenceRarity: refItem?.rarity,
      characterItem: itemLabel(myItem),
      note: ref.note,
      status,
      missingMods: missing
    })
  }
  return result
}

/** Monta a lista "o que falta", da mais importante para a menos. */
export function findGaps(reference: ImportedBuild | undefined, character: ImportedBuild | undefined): Gap[] {
  const gaps: Gap[] = []
  const stats = character?.stats ?? {}

  // 1) Resistências elementais abaixo do cap: o problema mais comum e mais perigoso.
  for (const [key, label] of [
    ['FireResist', 'fogo'],
    ['ColdResist', 'frio'],
    ['LightningResist', 'raio']
  ] as const) {
    const value = stats[key]
    if (value !== undefined && value < RES_CAP) {
      gaps.push({
        kind: 'resist',
        severity: RES_CAP - value >= 15 ? 'high' : 'medium',
        title: `Resistência a ${label}: ${value}% (faltam ${RES_CAP - value}%)`,
        detail: `O máximo padrão é ${RES_CAP}%. Abaixo disso você toma bem mais dano desse elemento.`,
        source: 'pob'
      })
    }
  }

  // 2) Atributos abaixo do exigido pelos itens/gemas: equipamento pode nem funcionar.
  for (const attr of ATTRIBUTES) {
    const have = stats[attr.key]
    const need = stats[attr.req]
    if (have !== undefined && need !== undefined && have < need) {
      gaps.push({
        kind: 'attribute',
        severity: 'high',
        title: `${attr.label}: ${have} de ${need} exigidos (faltam ${need - have})`,
        detail: 'Itens ou gemas que pedem mais atributo do que você tem ficam desativados.',
        source: 'pob'
      })
    }
  }

  if (!reference) return gaps

  // 3) Vida/escudo bem abaixo da referência.
  for (const key of ['Life', 'EnergyShield'] as const) {
    const ref = reference.stats[key]
    const mine = stats[key]
    if (ref && mine !== undefined && mine < ref * 0.8) {
      const label = key === 'Life' ? 'Vida' : 'Escudo de energia'
      gaps.push({
        kind: 'stat',
        severity: mine < ref * 0.6 ? 'high' : 'medium',
        title: `${label}: ${Math.round(mine)} contra ${Math.round(ref)} da referência`,
        source: 'pob'
      })
    }
  }

  // 4) Itens: slot vazio, único diferente ou mods faltando.
  for (const slot of compareSlots(reference, character)) {
    if (slot.status === 'empty') {
      gaps.push({
        kind: 'slot',
        severity: 'medium',
        slot: slot.slot,
        title: `${slotLabel(slot.slot)}: sem item (referência usa ${slot.referenceItem})`,
        source: 'estimate'
      })
    } else if (slot.status === 'different-unique') {
      gaps.push({
        kind: 'slot',
        severity: 'medium',
        slot: slot.slot,
        title: `${slotLabel(slot.slot)}: a referência usa o único ${slot.referenceItem}`,
        source: 'estimate'
      })
    } else if (slot.status === 'missing-mods') {
      gaps.push({
        kind: 'slot',
        severity: slot.missingMods.length >= 3 ? 'medium' : 'low',
        slot: slot.slot,
        title: `${slotLabel(slot.slot)}: ${slot.missingMods.length} mod(s) da referência faltando ou mais fracos`,
        missingMods: slot.missingMods,
        source: 'estimate'
      })
    }
  }

  // 5) Gemas da skill principal: nível e suportes.
  const refMain = reference.skills.find((g) =>
    g.gems.some((x) => !x.support && x.name === reference.mainSkill)
  )
  if (refMain && character) {
    const myMain = character.skills.find((g) =>
      g.gems.some((x) => !x.support && x.name === reference.mainSkill)
    )
    if (!myMain) {
      gaps.push({
        kind: 'gem',
        severity: 'high',
        title: `Você não usa a skill principal da referência (${reference.mainSkill})`,
        source: 'pob'
      })
    } else {
      const refGem = refMain.gems.find((x) => !x.support && x.name === reference.mainSkill)
      const myGem = myMain.gems.find((x) => !x.support && x.name === reference.mainSkill)
      if (refGem?.level && myGem?.level && myGem.level < refGem.level) {
        gaps.push({
          kind: 'gem',
          severity: 'medium',
          title: `${reference.mainSkill}: nível ${myGem.level} (referência: ${refGem.level})`,
          source: 'pob'
        })
      }
      const mySupports = new Set(myMain.gems.filter((x) => x.support).map((x) => x.name))
      const missingSupports = refMain.gems
        .filter((x) => x.support && !mySupports.has(x.name))
        .map((x) => x.name)
      if (missingSupports.length) {
        gaps.push({
          kind: 'gem',
          severity: 'medium',
          title: `${reference.mainSkill}: faltam suportes — ${missingSupports.join(', ')}`,
          source: 'pob'
        })
      }
    }
  }

  const order = { high: 0, medium: 1, low: 2 }
  return gaps.sort((a, b) => order[a.severity] - order[b.severity])
}

export function compareBuilds(
  reference: ImportedBuild | undefined,
  character: ImportedBuild | undefined
): BuildComparison {
  return {
    reference: reference ? summarize(reference) : undefined,
    character: character ? summarize(character) : undefined,
    stats: compareStats(reference, character),
    slots: reference ? compareSlots(reference, character) : [],
    gaps: findGaps(reference, character)
  }
}

/** Classe do item pelo slot, para a busca de preço (armas ficam sem classe: o PoB não informa). */
export function itemClassForSlot(slot: string): string {
  if (/^Ring/.test(slot)) return 'Rings'
  if (slot === 'Amulet') return 'Amulets'
  if (slot === 'Belt') return 'Belts'
  if (slot === 'Helmet') return 'Helmets'
  if (slot === 'Body Armour') return 'Body Armours'
  if (slot === 'Gloves') return 'Gloves'
  if (slot === 'Boots') return 'Boots'
  return ''
}
