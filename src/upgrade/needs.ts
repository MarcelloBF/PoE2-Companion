/**
 * Necessidades do agente de upgrade: o que dá para pedir, em quais slots isso
 * aparece como mod, como achar no trade e quanto um item já dá.
 *
 * A detecção automática usa só os números do painel de status (calculados pelo
 * PoB e salvos no código, ou recalculados pelo PoB headless): resistência abaixo
 * do cap, atributo abaixo do exigido, defesa principal abaixo da referência.
 */
import { RES_CAP } from '../build/compare'
import type { ImportedBuild } from '../build/types'
import type { ItemMod, ParsedItem } from '../parser/types'
import type { DetectedNeed, NeedKind, NeedOption, SkillLevelType, UpgradeNeed } from '../shared/upgrade'

const ARMOUR_SLOTS = ['Helmet', 'Body Armour', 'Gloves', 'Boots']
const JEWELLERY_SLOTS = ['Ring 1', 'Ring 2', 'Amulet', 'Belt']
const ALL_SLOTS = ['Weapon 1', 'Weapon 2', ...ARMOUR_SLOTS, ...JEWELLERY_SLOTS]

interface NeedDef extends NeedOption {
  /** Slots onde a necessidade pode aparecer como mod. */
  slots: string[]
  /** Stat do painel (PoB) usado na detecção e na estimativa. */
  statKey?: string
  /** Texto do filtro "pseudo" do trade que soma tudo (ex.: "#% total to Fire Resistance"). */
  pseudo?: string
  /** Templates de mod que contam para a necessidade, com o multiplicador. */
  mods: Array<{ template: string | RegExp; factor?: number }>
}

type Element = 'Fire' | 'Cold' | 'Lightning' | 'Chaos'

const RES_MODS = (el: Element) => [
  { template: `#% to ${el} Resistance` },
  ...(el === 'Chaos' ? [] : [{ template: '#% to all Elemental Resistances' }]),
  { template: new RegExp(`^#% to (${el} and \\w+|\\w+ and ${el}) Resistances$`) }
]

const ATTR_MODS = (attr: 'Strength' | 'Dexterity' | 'Intelligence') => [
  { template: `# to ${attr}` },
  { template: '# to all Attributes' },
  { template: new RegExp(`^# to (${attr} and \\w+|\\w+ and ${attr})$`) }
]

export const SKILL_LEVEL_TEMPLATES: Record<SkillLevelType, string> = {
  all: '# to Level of all Skills',
  spell: '# to Level of all Spell Skills',
  attack: '# to Level of all Attack Skills',
  melee: '# to Level of all Melee Skills',
  projectile: '# to Level of all Projectile Skills',
  minion: '# to Level of all Minion Skills'
}

export const SKILL_LEVEL_LABELS: Record<SkillLevelType, string> = {
  all: 'todas as skills',
  spell: 'feitiços',
  attack: 'ataques',
  melee: 'corpo a corpo',
  projectile: 'projéteis',
  minion: 'lacaios'
}

const RES_SLOTS = [...JEWELLERY_SLOTS, ...ARMOUR_SLOTS]

export const NEEDS: Record<NeedKind, NeedDef> = {
  'fire-res': {
    kind: 'fire-res',
    label: 'Resistência a fogo',
    needsAmount: true,
    unit: '%',
    slots: RES_SLOTS,
    statKey: 'FireResist',
    pseudo: '#% total to Fire Resistance',
    mods: RES_MODS('Fire')
  },
  'cold-res': {
    kind: 'cold-res',
    label: 'Resistência a frio',
    needsAmount: true,
    unit: '%',
    slots: RES_SLOTS,
    statKey: 'ColdResist',
    pseudo: '#% total to Cold Resistance',
    mods: RES_MODS('Cold')
  },
  'lightning-res': {
    kind: 'lightning-res',
    label: 'Resistência a raio',
    needsAmount: true,
    unit: '%',
    slots: RES_SLOTS,
    statKey: 'LightningResist',
    pseudo: '#% total to Lightning Resistance',
    mods: RES_MODS('Lightning')
  },
  'chaos-res': {
    kind: 'chaos-res',
    label: 'Resistência a caos',
    needsAmount: true,
    unit: '%',
    slots: RES_SLOTS,
    statKey: 'ChaosResist',
    pseudo: '#% total to Chaos Resistance',
    mods: RES_MODS('Chaos')
  },
  'all-res': {
    kind: 'all-res',
    label: 'Resistências elementais (soma)',
    needsAmount: true,
    unit: '%',
    slots: RES_SLOTS,
    pseudo: '#% total Elemental Resistance',
    mods: [
      { template: /^#% to (Fire|Cold|Lightning) Resistance$/ },
      { template: '#% to all Elemental Resistances', factor: 3 },
      { template: /^#% to (Fire|Cold|Lightning) and (Fire|Cold|Lightning) Resistances$/, factor: 2 }
    ]
  },
  life: {
    kind: 'life',
    label: 'Vida',
    needsAmount: true,
    slots: RES_SLOTS,
    statKey: 'Life',
    pseudo: '# total maximum Life',
    mods: [{ template: '# to maximum Life' }]
  },
  'energy-shield': {
    kind: 'energy-shield',
    label: 'Escudo de energia',
    needsAmount: true,
    slots: [...ARMOUR_SLOTS, 'Ring 1', 'Ring 2', 'Amulet', 'Belt'],
    statKey: 'EnergyShield',
    pseudo: '# total maximum Energy Shield',
    mods: [{ template: '# to maximum Energy Shield' }]
  },
  armour: {
    kind: 'armour',
    label: 'Armadura',
    needsAmount: true,
    slots: [...ARMOUR_SLOTS, 'Belt'],
    statKey: 'Armour',
    mods: [{ template: '# to Armour' }]
  },
  evasion: {
    kind: 'evasion',
    label: 'Evasão',
    needsAmount: true,
    slots: [...ARMOUR_SLOTS, 'Ring 1', 'Ring 2'],
    statKey: 'Evasion',
    mods: [{ template: '# to Evasion Rating' }]
  },
  str: {
    kind: 'str',
    label: 'Força',
    needsAmount: true,
    slots: [...JEWELLERY_SLOTS, ...ARMOUR_SLOTS],
    statKey: 'Str',
    pseudo: '# total to Strength',
    mods: ATTR_MODS('Strength')
  },
  dex: {
    kind: 'dex',
    label: 'Destreza',
    needsAmount: true,
    slots: [...JEWELLERY_SLOTS, ...ARMOUR_SLOTS],
    statKey: 'Dex',
    pseudo: '# total to Dexterity',
    mods: ATTR_MODS('Dexterity')
  },
  int: {
    kind: 'int',
    label: 'Inteligência',
    needsAmount: true,
    slots: [...JEWELLERY_SLOTS, ...ARMOUR_SLOTS],
    statKey: 'Int',
    pseudo: '# total to Intelligence',
    mods: ATTR_MODS('Intelligence')
  },
  'move-speed': {
    kind: 'move-speed',
    label: 'Velocidade de movimento',
    needsAmount: true,
    unit: '%',
    slots: ['Boots'],
    pseudo: '#% increased Movement Speed',
    mods: [{ template: '#% increased Movement Speed' }]
  },
  'skill-level': {
    kind: 'skill-level',
    label: 'Nível de gemas',
    needsAmount: true,
    slots: ['Amulet', 'Weapon 1', 'Weapon 2', 'Helmet', 'Gloves'],
    mods: []
  },
  damage: {
    kind: 'damage',
    label: 'Mais dano (pelos pesos do perfil)',
    needsAmount: false,
    slots: ALL_SLOTS,
    mods: []
  }
}

export const NEED_OPTIONS: NeedOption[] = Object.values(NEEDS).map(({ kind, label, needsAmount, unit }) => ({
  kind,
  label,
  needsAmount,
  unit
}))

/** Template do mod de nível de skill escolhido. */
export function skillLevelTemplate(need: UpgradeNeed): string {
  return SKILL_LEVEL_TEMPLATES[need.skillType ?? 'all']
}

/** Rótulo da necessidade com o valor ("Resistência a fogo +23%"). */
export function needLabel(need: UpgradeNeed): string {
  const def = NEEDS[need.kind]
  if (need.kind === 'skill-level')
    return `Nível de ${SKILL_LEVEL_LABELS[need.skillType ?? 'all']} +${need.amount ?? 1}`
  if (!def.needsAmount || !need.amount) return def.label
  return `${def.label} +${need.amount}${def.unit ?? ''}`
}

function matches(template: string, t: string | RegExp): boolean {
  return typeof t === 'string' ? t === template : t.test(template)
}

/** Quanto um mod conta para a necessidade (0 se não conta). */
export function modContribution(kind: NeedKind, mod: Pick<ItemMod, 'template' | 'values'>): number {
  const value = mod.values[0]
  if (value === undefined) return 0
  if (kind === 'skill-level') {
    return Object.values(SKILL_LEVEL_TEMPLATES).includes(mod.template) ? value : 0
  }
  for (const m of NEEDS[kind].mods) {
    if (matches(mod.template, m.template)) return value * (m.factor ?? 1)
  }
  return 0
}

/** O mod conta para a necessidade? ("mais dano" não tem mod próprio). */
export function modCountsForNeed(need: UpgradeNeed, mod: Pick<ItemMod, 'template' | 'values'>): boolean {
  if (need.kind === 'damage') return false
  if (need.kind === 'skill-level') return mod.template === skillLevelTemplate(need)
  return modContribution(need.kind, mod) > 0
}

/** Quanto um item inteiro dá para a necessidade (implicits, explicits e runas). */
export function needContribution(kind: NeedKind, item: ParsedItem | undefined, need?: UpgradeNeed): number {
  if (!item) return 0
  let total = 0
  for (const mod of [...item.implicits, ...item.explicits, ...item.runeMods]) {
    if (kind === 'skill-level' && need) {
      if (mod.template === skillLevelTemplate(need)) total += mod.values[0] ?? 0
      continue
    }
    total += modContribution(kind, mod)
  }
  return total
}

const RES_NEEDS: Array<[NeedKind, string]> = [
  ['fire-res', 'fogo'],
  ['cold-res', 'frio'],
  ['lightning-res', 'raio']
]

const ATTR_NEEDS: Array<[NeedKind, string, string]> = [
  ['str', 'Str', 'ReqStr'],
  ['dex', 'Dex', 'ReqDex'],
  ['int', 'Int', 'ReqInt']
]

/** Detecta necessidades a partir do painel de status (ordem: resistência, atributo, defesa). */
export function detectNeeds(character: ImportedBuild, reference?: ImportedBuild): DetectedNeed[] {
  const s = character.stats
  const out: DetectedNeed[] = []

  for (const [kind, pt] of RES_NEEDS) {
    const value = s[NEEDS[kind].statKey!]
    if (value === undefined || value >= RES_CAP) continue
    const missing = Math.ceil(RES_CAP - value)
    out.push({
      need: { kind, amount: missing },
      title: `Resistência a ${pt}: ${value}% / faltam ${missing}%`,
      detail: `O máximo padrão é ${RES_CAP}%. Abaixo disso você toma bem mais dano desse elemento.`
    })
  }

  const refChaos = reference?.stats['ChaosResist']
  const chaos = s['ChaosResist']
  if (refChaos !== undefined && chaos !== undefined && refChaos - chaos >= 5) {
    const missing = Math.ceil(refChaos - chaos)
    out.push({
      need: { kind: 'chaos-res', amount: missing },
      title: `Resistência a caos: ${chaos}% / referência ${refChaos}%`,
      detail: `Faltam ${missing}% para chegar na build de referência.`
    })
  }

  for (const [kind, key, req] of ATTR_NEEDS) {
    const value = s[key]
    const required = s[req]
    if (value === undefined || required === undefined || value >= required) continue
    const missing = Math.ceil(required - value)
    out.push({
      need: { kind, amount: missing },
      title: `${NEEDS[kind].label}: ${value} de ${required} exigidos (faltam ${missing})`,
      detail: 'Sem o atributo exigido, gemas ou itens ficam desativados.'
    })
  }

  if (reference) {
    const refLife = reference.stats['Life'] ?? 0
    const refEs = reference.stats['EnergyShield'] ?? 0
    const kind: NeedKind = refEs > refLife ? 'energy-shield' : 'life'
    const key = NEEDS[kind].statKey!
    const mine = s[key]
    const ref = reference.stats[key]
    if (mine !== undefined && ref !== undefined && mine < ref * 0.9) {
      const missing = Math.ceil(ref - mine)
      out.push({
        need: { kind, amount: missing },
        title: `${NEEDS[kind].label}: ${mine} / referência ${ref}`,
        detail: `Faltam ${missing} para a defesa principal da referência. Um item só raramente cobre tudo.`
      })
    }
  }
  return out
}
