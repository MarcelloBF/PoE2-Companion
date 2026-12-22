/**
 * Tipos da integração com o Path of Building 2 rodando em segundo plano (Fase 2b).
 */

export type PobStatus =
  | { state: 'not-configured' }
  | { state: 'invalid'; folder: string; error: string }
  | { state: 'stopped' | 'starting' | 'ready'; folder: string; version: string }
  | { state: 'error'; folder: string; version?: string; error: string }

export interface PobBuildInfo {
  className?: string
  ascendancy?: string
  level?: number
  mainSkill?: string
}

/** Stats calculados pelo PoB (mesmos nomes do XML: Life, FireResist, CombinedDPS...). */
export type PobStats = Record<string, number>

export interface PobCalcResult {
  info: PobBuildInfo
  stats: PobStats
  /** Quanto tempo o PoB levou (ms). */
  ms: number
}

/** Resultado de "e se eu equipar este item neste slot?". */
export interface PobSwapResult {
  slot: string
  itemName?: string
  before: PobStats
  after: PobStats
  ms: number
}
