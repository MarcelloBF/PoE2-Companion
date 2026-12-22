/**
 * Mostra o item interpretado, com cada mod traduzido e explicado em português.
 */
import { Translator } from '../../i18n/translator'
import type { ItemMod, ParsedItem } from '../../parser/types'

const translator = new Translator()

const RARITY_COLOR: Record<string, string> = {
  Normal: 'text-rarity-normal',
  Magic: 'text-rarity-magic',
  Rare: 'text-rarity-rare',
  Unique: 'text-rarity-unique',
  Gem: 'text-rarity-gem',
  Currency: 'text-poe-currency'
}

export function ItemView({ item }: { item: ParsedItem }): React.JSX.Element {
  const color = RARITY_COLOR[item.rarity] ?? 'text-poe-text'
  const req = item.requirements
  const reqParts = [
    req.level && `Nível ${req.level}`,
    req.str && `${req.str} For`,
    req.dex && `${req.dex} Des`,
    req.int && `${req.int} Int`
  ].filter(Boolean)

  return (
    <div className="space-y-2">
      <header className="text-center">
        {item.name && <div className={`font-display text-lg ${color}`}>{item.name}</div>}
        <div className={`font-display ${item.name ? 'text-sm' : 'text-lg'} ${color}`}>{item.typeLine}</div>
        <div className="text-xs text-poe-muted">
          {translator.rarity(item.rarity)} · {translator.itemClass(item.itemClass)}
          {item.itemLevel !== undefined && ` · ilvl ${item.itemLevel}`}
          {item.gemLevel !== undefined && ` · nível ${item.gemLevel}`}
          {item.waystoneTier !== undefined && ` · tier ${item.waystoneTier}`}
          {item.quality !== undefined && ` · qualidade ${item.quality}%`}
        </div>
        {reqParts.length > 0 && <div className="text-xs text-poe-muted">Requer: {reqParts.join(', ')}</div>}
        <div className="mt-1 flex justify-center gap-2 text-xs">
          {item.corrupted && <span className="rounded bg-red-950 px-1.5 text-red-300">Corrompido</span>}
          {item.unidentified && (
            <span className="rounded bg-stone-800 px-1.5 text-stone-300">Não identificado</span>
          )}
          {item.sockets !== undefined && (
            <span className="rounded bg-stone-800 px-1.5">{item.sockets} soquete(s)</span>
          )}
          {item.stackSize && (
            <span className="rounded bg-stone-800 px-1.5">
              Pilha: {item.stackSize.current}/{item.stackSize.max}
            </span>
          )}
        </div>
      </header>

      <ModList title="Encantamentos" mods={item.enchants} />
      <ModList title="Runas" mods={item.runeMods} />
      <ModList title="Implícitos" mods={item.implicits} />
      <ModList title="Modificadores" mods={item.explicits} />
    </div>
  )
}

function ModList({ title, mods }: { title: string; mods: ItemMod[] }) {
  if (mods.length === 0) return null
  return (
    <section>
      <h3 className="mb-1 border-b border-poe-border text-xs uppercase tracking-wide text-poe-muted">
        {title}
      </h3>
      <ul className="space-y-1">
        {mods.map((mod, i) => (
          <ModLine key={i} mod={mod} />
        ))}
      </ul>
    </section>
  )
}

function ModLine({ mod }: { mod: ItemMod }) {
  const t = translator.translateMod(mod)
  return (
    <li className="text-sm leading-snug">
      <div className="flex items-start gap-1.5">
        {mod.affix && (
          <span
            className="mt-0.5 shrink-0 rounded bg-stone-800 px-1 text-[10px] text-poe-muted"
            title={mod.affix === 'prefix' ? 'Prefixo' : 'Sufixo'}
          >
            {mod.affix === 'prefix' ? 'P' : 'S'}
            {mod.tier !== undefined && mod.tier}
          </span>
        )}
        <span className="text-rarity-magic">{t.text}</span>
        {!t.translated && (
          <span className="shrink-0 rounded border border-poe-border px-1 text-[10px] text-poe-muted">
            sem tradução
          </span>
        )}
      </div>
      {t.explanation && <div className="pl-1 text-xs text-poe-muted">{t.explanation}</div>}
    </li>
  )
}
