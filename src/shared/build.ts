/**
 * Tipos da Fase 2 que a interface recebe (builds, comparação, perfil de valor).
 */
import type { PriceResult } from './price'

export type BuildRole = 'reference' | 'character'

export interface BuildSummary {
  name: string
  className?: string
  ascendancy?: string
  level?: number
  mainSkill?: string
  /** O código tinha stats calculados pelo PoB? (arquivos .build não têm) */
  hasStats: boolean
  source: 'pob-code' | 'pobbin' | 'buildplanner-file'
}

export interface SavedBuildInfo extends BuildSummary {
  id: number
  role: BuildRole
  active: boolean
  importedAt: number
  warnings: string[]
  /** Tem o XML do PoB guardado (dá para recalcular com o PoB headless). */
  hasPobXml: boolean
  /** Quando os stats foram recalculados pelo PoB headless (ms). */
  statsRecalculatedAt?: number
}

/** De onde veio o número (regra 9): calculado pelo PoB ou estimativa aproximada. */
export type NumberSource = 'pob' | 'estimate'

export interface ComparedStat {
  key: string
  label: string
  unit?: '%'
  group: 'defesa' | 'resistência' | 'atributo' | 'ataque'
  reference?: number
  character?: number
  /** Meta: o cap (resistências) ou o valor da referência. */
  target?: number
  status: 'ok' | 'close' | 'low' | 'unknown'
}

export interface MissingMod {
  template: string
  /** Texto de exemplo (da referência). */
  text: string
  referenceValue: number
  characterValue?: number
}

export interface SlotComparison {
  slot: string
  referenceItem?: string
  referenceRarity?: string
  characterItem?: string
  note?: string
  status: 'ok' | 'empty' | 'different-unique' | 'missing-mods' | 'note-only'
  missingMods: MissingMod[]
}

export interface Gap {
  kind: 'resist' | 'attribute' | 'stat' | 'slot' | 'gem'
  severity: 'high' | 'medium' | 'low'
  title: string
  detail?: string
  slot?: string
  missingMods?: MissingMod[]
  source: NumberSource
}

export interface BuildComparison {
  reference?: BuildSummary
  character?: BuildSummary
  stats: ComparedStat[]
  slots: SlotComparison[]
  gaps: Gap[]
}

/** Resultado de "quanto custa um item parecido com o da referência". */
export interface SlotCostResult {
  slot: string
  price?: PriceResult
  error?: string
}

/** Um peso do perfil de valor: quanto um mod importa para esta build. */
export interface ProfileWeight {
  /** Template do mod, igual ao do parser ("# to maximum Life"). */
  template: string
  /** Rótulo em português para mostrar na tela. */
  label: string
  /** 0 = ignorar, 1 = normal, 2+ = muito importante. */
  weight: number
  /** Limite útil (ex.: resistência até o cap). Opcional. */
  cap?: number
}

/**
 * Perfil de valor da build: o que vale a pena num item para ESTA build.
 * Gerado a partir da referência e editável pelo usuário. Usado pelo agente de upgrade (Fase 3).
 */
export interface BuildProfile {
  buildId: number
  buildName: string
  weights: ProfileWeight[]
  /** true depois que o usuário editou (o app não sobrescreve sozinho). */
  edited: boolean
  updatedAt: number
}

export type ImportInput =
  | { kind: 'text'; text: string }
  | { kind: 'file'; fileName: string; content: string }
  | { kind: 'buildplanner'; fileName: string }

export interface ImportResult {
  build?: SavedBuildInfo
  error?: string
}

/** Nomes dos slots (como o PoB chama) em português. */
const SLOT_LABELS: Record<string, string> = {
  'Weapon 1': 'Arma',
  'Weapon 2': 'Segunda mão',
  'Weapon 1 Swap': 'Arma (troca)',
  'Weapon 2 Swap': 'Segunda mão (troca)',
  Helmet: 'Elmo',
  'Body Armour': 'Armadura',
  Gloves: 'Luvas',
  Boots: 'Botas',
  Amulet: 'Amuleto',
  'Ring 1': 'Anel 1',
  'Ring 2': 'Anel 2',
  Belt: 'Cinto'
}

export function slotLabel(slot: string): string {
  return SLOT_LABELS[slot] ?? slot
}
