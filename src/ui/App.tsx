/**
 * Raiz da interface. A mesma página serve duas janelas:
 *  - "#overlay": o overlay do price check;
 *  - "#panel": o painel por cima do jogo (Build, Craft, Árvore);
 *  - sem hash: a janela principal, com barra lateral.
 */
import { useEffect, useState } from 'react'
import {
  Coins,
  Hammer,
  House,
  Pickaxe,
  ScrollText,
  Settings as SettingsIcon,
  ShieldCheck
} from 'lucide-react'
import type { Settings } from '../shared/settings'
import { Overlay } from './overlay/Overlay'
import { Panel } from './panel/Panel'
import { Onboarding } from './components/Onboarding'
import { CharacterPage, type CharacterSub } from './pages/CharacterPage'
import { CraftingPage } from './pages/CraftingPage'
import { FarmPage, type FarmSub } from './pages/FarmPage'
import { HomePage } from './pages/HomePage'
import { PricePage, type PriceSub } from './pages/PricePage'
import { SettingsPage } from './pages/SettingsPage'

export type Tab = 'home' | 'price' | 'character' | 'farm' | 'crafting' | 'settings'

/** Para onde ir: aba e, se quiser, a sub-aba dela. */
export type Nav =
  | { tab: 'price'; sub?: PriceSub }
  | { tab: 'character'; sub?: CharacterSub }
  | { tab: 'farm'; sub?: FarmSub }
  | { tab: 'home' | 'crafting' | 'settings'; sub?: undefined }

const TABS: Array<{ id: Tab; label: string; subtitle: string; icon: typeof Coins }> = [
  { id: 'home', label: 'Início', subtitle: 'O essencial num lugar só.', icon: House },
  {
    id: 'price',
    label: 'Preço',
    subtitle: 'Quanto vale um item, cotações e mais negociados, histórico, conversor e wishlist.',
    icon: Coins
  },
  {
    id: 'character',
    label: 'Personagem',
    subtitle: 'Seu personagem, a build que você quer alcançar e o que melhorar.',
    icon: ScrollText
  },
  {
    id: 'farm',
    label: 'Farm',
    subtitle: 'Sua sessão de farm, o Divine por hora e o que vale a pena pegar.',
    icon: Pickaxe
  },
  {
    id: 'crafting',
    label: 'Crafting',
    subtitle: 'Chances e custo de craftar. O app só calcula: quem crafta é você.',
    icon: Hammer
  },
  { id: 'settings', label: 'Configurações', subtitle: 'Liga, atalhos e opções.', icon: SettingsIcon }
]

export function App(): React.JSX.Element {
  if (window.location.hash === '#overlay') return <Overlay />
  if (window.location.hash === '#panel') return <Panel />
  return <MainWindow />
}

function MainWindow(): React.JSX.Element {
  // key: muda a cada navegação, para a página abrir de novo na sub-aba pedida.
  const [nav, setNav] = useState<Nav & { key: number }>({ tab: 'home', key: 0 })
  const tab = nav.tab
  const go = (n: Nav) => setNav({ ...n, key: nav.key + 1 } as Nav & { key: number })
  const [settings, setSettings] = useState<Settings>()

  useEffect(() => {
    void window.api.getSettings().then(setSettings)
  }, [])

  const current = TABS.find((t) => t.id === tab)!

  return (
    <div className="flex h-screen text-poe-text">
      {settings && !settings.onboarded && <Onboarding settings={settings} onDone={setSettings} />}
      <aside className="flex w-56 shrink-0 flex-col border-r border-poe-border bg-black/30">
        <div className="px-5 pb-5 pt-6">
          <div className="font-display text-2xl font-bold leading-none text-poe-text">PoE2</div>
          <div className="mt-1 font-display text-xs uppercase tracking-[0.3em] text-poe-gold">Companion</div>
          <div className="mt-4 h-px bg-gradient-to-r from-poe-accent/70 via-poe-accent/20 to-transparent" />
        </div>

        <nav className="flex flex-1 flex-col gap-1 px-3">
          {TABS.map((t) => {
            const Icon = t.icon
            const active = t.id === tab
            return (
              <button
                key={t.id}
                onClick={() => go({ tab: t.id } as Nav)}
                className={`relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm transition-colors ${
                  active
                    ? 'bg-poe-accent/15 text-poe-gold-bright'
                    : 'text-poe-muted hover:bg-white/[0.03] hover:text-poe-text'
                }`}
              >
                {active && <span className="absolute inset-y-2 left-0 w-0.5 rounded-full bg-poe-gold" />}
                <Icon size={18} strokeWidth={1.75} className={active ? 'text-poe-gold' : ''} />
                {t.label}
              </button>
            )
          })}
        </nav>

        {settings && (
          <div className="space-y-2 border-t border-poe-border px-5 py-4 text-xs text-poe-muted">
            <div className="flex items-center justify-between gap-2">
              <span>Preço</span>
              <kbd className="chip font-mono text-poe-text">{settings.priceCheckHotkey}</kbd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span>Loot</span>
              <kbd className="chip font-mono text-poe-text">{settings.lootHotkey}</kbd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span>Painel no jogo</span>
              <kbd className="chip font-mono text-poe-text">{settings.panelHotkey}</kbd>
            </div>
            <div className="flex items-start gap-1.5 pt-1 text-[11px] leading-snug">
              <ShieldCheck size={13} className="mt-px shrink-0 text-poe-good" />
              Só lê o item copiado. Nunca joga, compra ou troca por você.
            </div>
          </div>
        )}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="border-b border-poe-border/70 px-8 pb-4 pt-6">
          <h1 className="page-title">{current.label}</h1>
          <p className="mt-1 text-sm text-poe-muted">{current.subtitle}</p>
        </header>
        <main className="flex-1 overflow-y-auto px-8 py-6">
          {!settings ? (
            <p className="text-poe-muted">Carregando…</p>
          ) : nav.tab === 'home' ? (
            <HomePage key={nav.key} settings={settings} onNavigate={go} />
          ) : nav.tab === 'price' ? (
            <PricePage key={nav.key} hotkey={settings.priceCheckHotkey} initialSub={nav.sub} />
          ) : nav.tab === 'character' ? (
            <CharacterPage key={nav.key} initialSub={nav.sub} />
          ) : nav.tab === 'farm' ? (
            <FarmPage key={nav.key} initialSub={nav.sub} />
          ) : nav.tab === 'crafting' ? (
            <CraftingPage onOpenUpgrade={() => go({ tab: 'character', sub: 'upgrade' })} />
          ) : (
            <SettingsPage settings={settings} onSaved={setSettings} />
          )}
        </main>
      </div>
    </div>
  )
}
