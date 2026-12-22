/**
 * Tipos da build importada (Fase 2). Mesmo formato para:
 *  - build de referência (a que eu quero seguir) e
 *  - meu personagem atual,
 * venham de um código PoB ou de um arquivo .build do Build Planner do jogo.
 */
import type { ParsedItem } from '../parser/types'

export type BuildSource = 'pob-code' | 'pobbin' | 'buildplanner-file'
export type BuildRole = 'reference' | 'character'

export interface BuildGem {
  name: string
  level?: number
  quality?: number
  enabled: boolean
  support: boolean
}

export interface BuildSkillGroup {
  label?: string
  slot?: string
  enabled: boolean
  gems: BuildGem[]
  /** Observação do autor (arquivo .build). */
  note?: string
}

/** Item equipado num slot ("Ring 1", "Body Armour"...). */
export interface BuildSlotItem {
  slot: string
  item?: ParsedItem
  /** Dica em texto livre (arquivo .build ou nota do PoB). */
  note?: string
}

export interface ImportedBuild {
  name: string
  className?: string
  ascendancy?: string
  level?: number
  /** Nome da skill principal (grupo principal do PoB). */
  mainSkill?: string
  skills: BuildSkillGroup[]
  slots: BuildSlotItem[]
  /**
   * Stats calculados pelo próprio Path of Building e salvos no XML
   * (Life, EnergyShield, FireResist, ReqStr, CombinedDPS, TotalEHP...).
   * Arquivos .build não têm isso.
   */
  stats: Record<string, number>
  notes?: string
  source: BuildSource
  /** XML original do PoB (para recalcular com o Path of Building headless). */
  pobXml?: string
  /** Os stats foram recalculados pelo PoB headless (e não lidos do código)? */
  statsRecalculatedAt?: number
  /** Avisos sobre o que não pôde ser lido. */
  warnings: string[]
}
