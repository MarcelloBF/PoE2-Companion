/**
 * Mapeia um mod do item (template) para o ID de filtro da API de trade.
 *
 * A lista oficial (GET /api/trade2/data/stats) traz grupos (explicit, implicit,
 * rune, pseudo...) com entradas { id: "explicit.stat_3372524247",
 * text: "#% to Fire Resistance" }. Indexamos pelo texto normalizado, igual ao
 * template que o parser gera.
 *
 * Alguns stats existem em duas versões: global e "(Local)" (ex.: "# to Armour"
 * num anel é global; numa armadura é local). Para armas e armaduras damos
 * preferência à versão local.
 */
import { normalizeStatText } from '../parser/modText'
import type { ItemMod, ModKind } from '../parser/types'
import type { TradeStatGroup } from './trade'

/** Grupo do trade correspondente a cada origem de mod. */
const GROUP_BY_KIND: Record<ModKind, string[]> = {
  explicit: ['explicit'],
  implicit: ['implicit'],
  rune: ['rune'],
  enchant: ['enchant'],
  crafted: ['crafted', 'explicit'],
  fractured: ['fractured', 'explicit'],
  desecrated: ['desecrated', 'explicit']
}

export class StatIndex {
  /** grupo -> texto normalizado -> id */
  private readonly byGroup = new Map<string, Map<string, string>>()

  constructor(groups: TradeStatGroup[]) {
    for (const group of groups) {
      const map = new Map<string, string>()
      for (const entry of group.entries) {
        const key = normalizeStatText(entry.text)
        // Em textos duplicados, fica o primeiro (o mais comum na lista oficial).
        if (!map.has(key)) map.set(key, entry.id)
      }
      this.byGroup.set(group.id, map)
    }
  }

  /** Procura um texto exato num grupo. */
  lookup(group: string, text: string): string | undefined {
    return this.byGroup.get(group)?.get(normalizeStatText(text))
  }

  /** Acha o ID de filtro para um mod do item. */
  findForMod(
    mod: Pick<ItemMod, 'template' | 'kind'>,
    opts: { preferLocal?: boolean } = {}
  ): string | undefined {
    for (const group of GROUP_BY_KIND[mod.kind]) {
      if (opts.preferLocal) {
        const local = this.lookup(group, `${mod.template} (Local)`)
        if (local) return local
      }
      const id = this.lookup(group, mod.template) ?? this.lookup(group, `${mod.template} (Local)`)
      if (id) return id
    }
    return undefined
  }
}
