/**
 * Tela "Início": o essencial num lugar só. Seu atalho, o último preço, a sessão de farm,
 * o personagem e o que falta configurar.
 */
import { useEffect, useState } from 'react'
import { ArrowRight, Coins, Lightbulb, Pickaxe, ScrollText, TrendingUp } from 'lucide-react'
import type { SavedBuildInfo } from '../../shared/build'
import type { HistoryItem } from '../../shared/extras'
import type { SessionSummary } from '../../shared/farm'
import { formatCurrency } from '../../shared/format'
import { homeTips } from '../../shared/home'
import type { MarketRate } from '../../shared/market'
import type { OverlayState } from '../../shared/ipc'
import type { Settings } from '../../shared/settings'
import type { Nav } from '../App'

interface LastPrice {
  name: string
  divine?: number
  exalted?: number
  at: number
}

export function HomePage(props: { settings: Settings; onNavigate: (n: Nav) => void }): React.JSX.Element {
  const { settings, onNavigate } = props
  const [builds, setBuilds] = useState<SavedBuildInfo[]>()
  const [session, setSession] = useState<SessionSummary | null>()
  const [last, setLast] = useState<LastPrice | null>()
  const [rates, setRates] = useState<MarketRate[]>()
  const [now] = useState(() => Date.now())

  useEffect(() => {
    void window.api.listBuilds().then(setBuilds)
    void window.api.getFarmOverview().then((r) => setSession(r.overview?.active ?? null))
    void window.api.extrasHistory().then((h: HistoryItem[]) => {
      const i = h[0]
      setLast(i ? { name: i.itemName, divine: i.lastDivine, exalted: i.lastExalted, at: i.lastAt } : null)
    })
    void window.api.extrasMarket().then((r) => {
      if ('rates' in r) setRates(r.rates)
    })
    return window.api.onPriceChecked((s: OverlayState) => {
      if (s.status !== 'result') return
      setLast({
        name: s.item.name ?? s.item.typeLine,
        divine: s.price.medianDivine ?? s.price.unitDivine,
        exalted: s.price.medianExalted ?? s.price.unitExalted,
        at: s.price.pricedAt
      })
    })
  }, [])

  const character = builds?.find((b) => b.role === 'character' && b.active)
  const reference = builds?.find((b) => b.role === 'reference' && b.active)
  const tips =
    builds && session !== undefined
      ? homeTips({
          hasCharacter: !!character,
          hasReference: !!reference,
          contact: settings.contact,
          farmSession:
            session && session.session.status !== 'finished'
              ? {
                  status: session.session.status,
                  startedAt: session.session.startedAt,
                  strategyName: session.session.strategyName
                }
              : undefined,
          now
        })
      : []

  return (
    <div className="space-y-5">
      <section className="panel flex flex-wrap items-center gap-4">
        <div className="flex-1">
          <div className="font-display text-lg text-poe-gold">Como usar no jogo</div>
          <p className="text-sm text-poe-muted">
            Deixe o mouse sobre um item e aperte o atalho. O preço aparece na hora, perto do cursor.
          </p>
          <p className="text-xs text-poe-muted">
            Painel com build, craft e árvore por cima do jogo:{' '}
            <kbd className="chip font-mono text-poe-text">{settings.panelHotkey}</kbd>
          </p>
        </div>
        <kbd className="rounded-lg border border-poe-accent/60 bg-poe-accent/10 px-4 py-2 font-mono text-xl text-poe-gold-bright">
          {settings.priceCheckHotkey}
        </kbd>
      </section>

      {tips.length > 0 && (
        <section className="space-y-2">
          {tips.map((t) => (
            <div key={t.id} className="panel flex flex-wrap items-center gap-3 border-poe-accent/30 text-sm">
              <Lightbulb size={16} className="shrink-0 text-poe-gold" />
              <span className="min-w-0 flex-1">{t.text}</span>
              <button className="btn" onClick={() => onNavigate(t.target)}>
                {t.action}
              </button>
            </div>
          ))}
        </section>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <Card
          icon={Coins}
          title="Último preço"
          action="Ver histórico"
          onAction={() => onNavigate({ tab: 'price', sub: 'history' })}
        >
          {last === undefined ? (
            <Muted>Carregando…</Muted>
          ) : last === null ? (
            <Muted>
              Nenhuma consulta ainda. Use o atalho no jogo ou cole o texto de um item na aba Preço →
              Consultar.
            </Muted>
          ) : (
            <>
              <div className="truncate font-medium">{last.name}</div>
              <div className="font-display text-2xl text-poe-value">
                {last.divine !== undefined ? formatCurrency(last.divine, 'divine') : 'sem preço'}
              </div>
              {last.exalted !== undefined && (
                <Muted>
                  {formatCurrency(last.exalted, 'exalted')} · {new Date(last.at).toLocaleString('pt-BR')}
                </Muted>
              )}
            </>
          )}
        </Card>

        <Card
          icon={Pickaxe}
          title="Farm"
          action={session ? 'Abrir sessão' : 'Começar uma sessão'}
          onAction={() => onNavigate({ tab: 'farm' })}
        >
          {session === undefined ? (
            <Muted>Carregando…</Muted>
          ) : session === null ? (
            <Muted>Nenhuma sessão aberta. Abra uma para saber quanto você ganha por hora.</Muted>
          ) : (
            <>
              <div className="font-medium">
                {session.session.strategyName}{' '}
                <span className="chip">{session.session.status === 'running' ? 'rodando' : 'pausada'}</span>
              </div>
              <div className="font-display text-2xl text-poe-value">
                {formatCurrency(session.netDivine, 'divine')} de lucro
              </div>
              <Muted>
                {Math.round(session.elapsedMs / 60_000)} min · {session.session.maps} mapas
                {session.divinePerHour !== undefined &&
                  ` · ${formatCurrency(session.divinePerHour, 'divine')}/hora`}
              </Muted>
            </>
          )}
        </Card>

        <Card
          icon={ScrollText}
          title="Personagem"
          action={character ? 'Ver o que melhorar' : 'Importar personagem'}
          onAction={() => onNavigate({ tab: 'character', sub: character ? 'upgrade' : 'builds' })}
        >
          {builds === undefined ? (
            <Muted>Carregando…</Muted>
          ) : character ? (
            <>
              <div className="font-medium">{character.name}</div>
              <Muted>
                {reference ? `Comparando com: ${reference.name}` : 'Sem build de referência para comparar.'}
              </Muted>
            </>
          ) : (
            <Muted>Nenhum personagem importado ainda.</Muted>
          )}
        </Card>

        <Card
          icon={TrendingUp}
          title="Mercado agora"
          action="Ver mercado"
          onAction={() => onNavigate({ tab: 'price', sub: 'market' })}
        >
          {rates === undefined ? (
            <Muted>Carregando cotação…</Muted>
          ) : (
            <div className="space-y-1.5">
              {rates
                .filter((r) => r.id !== 'exalted')
                .slice(0, 3)
                .map((r) => (
                  <div key={r.id} className="flex items-center gap-2">
                    {r.image && (
                      <img src={r.image} alt="" width={24} height={24} className="object-contain" />
                    )}
                    <span className="text-sm">1 {r.name.replace(' Orb', '')} =</span>
                    <span className="font-display text-lg text-poe-value">
                      {r.exalted >= 10
                        ? Math.round(r.exalted)
                        : r.exalted.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}{' '}
                      Exalted
                    </span>
                  </div>
                ))}
              <Muted>Cotação do poe.ninja{settings.league ? ` (${settings.league})` : ''}.</Muted>
            </div>
          )}
        </Card>
      </div>
    </div>
  )
}

function Card(props: {
  icon: typeof Coins
  title: string
  action: string
  onAction: () => void
  children: React.ReactNode
}): React.JSX.Element {
  const Icon = props.icon
  return (
    <section className="panel flex flex-col gap-2">
      <div className="flex items-center gap-2 text-xs uppercase tracking-wider text-poe-muted">
        <Icon size={14} className="text-poe-gold" /> {props.title}
      </div>
      <div className="min-h-[4.5rem] space-y-0.5">{props.children}</div>
      <button
        className="mt-auto flex items-center gap-1 self-start text-sm text-poe-gold hover:text-poe-gold-bright"
        onClick={props.onAction}
      >
        {props.action} <ArrowRight size={14} />
      </button>
    </section>
  )
}

function Muted({ children }: { children: React.ReactNode }): React.JSX.Element {
  return <p className="text-sm text-poe-muted">{children}</p>
}
