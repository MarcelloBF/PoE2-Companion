/**
 * Configurações do usuário: tipo, valores padrão e validação.
 * Ficam salvas em JSON na pasta de dados do app (%APPDATA%/poe2-companion).
 */
import { normalizeChatBinds, type ChatBind } from './chatBinds'

export type TradeStatus = 'available' | 'securable' | 'online' | 'onlineleague' | 'any'
export type CopyMode = 'advanced' | 'simple'

export interface Settings {
  /** ID da liga (vazio = usar a primeira da lista do poe.ninja, que é a liga temporária atual). */
  league: string
  /** Atalho do price check, no formato do Electron ("Ctrl+D", "Alt+Q"...). */
  priceCheckHotkey: string
  /** "advanced" envia Ctrl+Alt+C (traz tiers/faixas); "simple" envia Ctrl+C. */
  copyMode: CopyMode
  /** Contato enviado no User-Agent (a GGG pede). Ex.: seu e-mail ou usuário do fórum. */
  contact: string
  /** Quais vendedores considerar no trade. */
  tradeStatus: TradeStatus
  /** Mínimo de cada mod na busca, em % do valor do seu item. */
  minValuePercent: number
  /** Validade do cache do poe.ninja, em minutos (mínimo 15). */
  ninjaCacheMinutes: number
  /** Devolve ao clipboard o que havia nele antes do Ctrl+C. */
  restoreClipboard: boolean
  /** Pasta do Path of Building 2 instalado (vazio = tentar detectar). Usada na Fase 2b. */
  pobFolder: string
  /** Agente de upgrade: máximo de buscas no trade por pedido (regra 2). */
  upgradeMaxSearches: number
  /** Agente de upgrade: mínimo dos mods mantidos, em % do valor do item atual. */
  upgradeKeepPercent: number
  /** Atalho "adicionar ao loot" da sessão de farm (Fase 4). */
  lootHotkey: string
  /** Atalho que abre/fecha o painel por cima do jogo (não aperta nada no jogo). */
  panelHotkey: string
  /** Binds de comando de chat (ver chatBinds.ts): uma tecla = um comando. */
  chatBinds: ChatBind[]
  /** Já passou pelo passo a passo de primeiro uso? */
  onboarded: boolean
}

export const DEFAULT_SETTINGS: Settings = {
  league: '',
  priceCheckHotkey: 'Ctrl+D',
  copyMode: 'advanced',
  contact: '',
  tradeStatus: 'available',
  minValuePercent: 85,
  ninjaCacheMinutes: 20,
  restoreClipboard: true,
  pobFolder: '',
  upgradeMaxSearches: 3,
  upgradeKeepPercent: 90,
  lootHotkey: 'Ctrl+Shift+D',
  panelHotkey: 'Ctrl+Shift+B',
  chatBinds: [],
  onboarded: false
}

const TRADE_STATUSES: TradeStatus[] = ['available', 'securable', 'online', 'onlineleague', 'any']

/** Completa campos ausentes e corrige valores fora do permitido (ex.: arquivo editado à mão). */
export function normalizeSettings(input: unknown): Settings {
  const raw = (typeof input === 'object' && input !== null ? input : {}) as Partial<
    Record<keyof Settings, unknown>
  >
  const str = (v: unknown, fallback: string) => (typeof v === 'string' ? v : fallback)
  const num = (v: unknown, fallback: number, min: number, max: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback

  return {
    league: str(raw.league, DEFAULT_SETTINGS.league).trim(),
    priceCheckHotkey:
      str(raw.priceCheckHotkey, DEFAULT_SETTINGS.priceCheckHotkey).trim() ||
      DEFAULT_SETTINGS.priceCheckHotkey,
    copyMode: raw.copyMode === 'simple' ? 'simple' : 'advanced',
    contact: str(raw.contact, '').trim().slice(0, 100),
    tradeStatus: TRADE_STATUSES.includes(raw.tradeStatus as TradeStatus)
      ? (raw.tradeStatus as TradeStatus)
      : DEFAULT_SETTINGS.tradeStatus,
    minValuePercent: num(raw.minValuePercent, DEFAULT_SETTINGS.minValuePercent, 50, 100),
    // Regra 3 do projeto: o cache do poe.ninja nunca fica abaixo de 15 minutos.
    ninjaCacheMinutes: num(raw.ninjaCacheMinutes, DEFAULT_SETTINGS.ninjaCacheMinutes, 15, 24 * 60),
    restoreClipboard: typeof raw.restoreClipboard === 'boolean' ? raw.restoreClipboard : true,
    pobFolder: str(raw.pobFolder, '').trim(),
    upgradeMaxSearches: Math.round(num(raw.upgradeMaxSearches, DEFAULT_SETTINGS.upgradeMaxSearches, 1, 6)),
    upgradeKeepPercent: num(raw.upgradeKeepPercent, DEFAULT_SETTINGS.upgradeKeepPercent, 50, 100),
    lootHotkey: str(raw.lootHotkey, DEFAULT_SETTINGS.lootHotkey).trim() || DEFAULT_SETTINGS.lootHotkey,
    panelHotkey: str(raw.panelHotkey, DEFAULT_SETTINGS.panelHotkey).trim() || DEFAULT_SETTINGS.panelHotkey,
    chatBinds: normalizeChatBinds(raw.chatBinds),
    onboarded: raw.onboarded === true
  }
}
