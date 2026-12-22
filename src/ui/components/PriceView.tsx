/**
 * Mostra o preço: valor em Exalted e Divine, anúncios mais baratos, mediana,
 * filtros usados e avisos. Os botões só abrem o site ou copiam texto: o app
 * NUNCA compra nem manda mensagem sozinho.
 */
import { useState } from 'react'
import { ExternalLink } from 'lucide-react'
import { formatCurrency } from '../../shared/format'
import type { PricedListing, PriceResult } from '../../shared/price'

const SOURCE_LABEL: Record<PriceResult['source'], string> = {
  'ninja-exchange': 'poe.ninja (Currency Exchange)',
  'ninja-unique': 'poe.ninja (únicos)',
  trade: 'Trade oficial (anúncios)',
  none: 'Sem preço'
}

function Value({ divine, exalted }: { divine?: number; exalted?: number }) {
  if (divine === undefined) return <span className="text-poe-muted">—</span>
  return (
    <span>
      <span className="text-poe-value">{formatCurrency(exalted ?? NaN, 'exalted')}</span>
      <span className="text-poe-muted"> · {formatCurrency(divine, 'divine')}</span>
    </span>
  )
}

export function PriceView({
  price,
  actions
}: {
  price: PriceResult
  /** Botões de refazer a busca, logo abaixo do preço. */
  actions?: React.ReactNode
}): React.JSX.Element {
  return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="chip">{SOURCE_LABEL[price.source]}</span>
        {price.league && <span className="chip">{price.league}</span>}
      </div>

      {price.source !== 'none' && (
        <div className="rounded-lg border border-poe-border bg-black/30 p-3">
          {price.source === 'trade' ? (
            <>
              <Hero label="Mais barato" divine={price.unitDivine} exalted={price.unitExalted} />
              <Row label="Preço típico (dos 10 mais baratos)">
                <Value divine={price.medianDivine} exalted={price.medianExalted} />
              </Row>
              <Row label="Anúncios encontrados">{price.totalListings ?? 0}</Row>
            </>
          ) : (
            <>
              <Hero label="Valor unitário" divine={price.unitDivine} exalted={price.unitExalted} />
              {price.stackSize !== undefined && price.stackSize > 1 && (
                <Row label={`Pilha (${price.stackSize})`}>
                  <Value divine={price.totalDivine} exalted={price.totalExalted} />
                </Row>
              )}
              {price.change7d !== undefined && (
                <Row label="Variação 7 dias">
                  <span className={price.change7d >= 0 ? 'text-green-400' : 'text-red-400'}>
                    {price.change7d >= 0 ? '+' : ''}
                    {price.change7d.toFixed(1)}%
                  </span>
                </Row>
              )}
              {price.listingCount !== undefined && (
                <Row label="Anúncios no poe.ninja">{price.listingCount}</Row>
              )}
            </>
          )}
        </div>
      )}

      {actions}

      {price.listings && price.listings.length > 0 && <Listings listings={price.listings} />}

      {price.queryDescription && <p className="text-[11px] text-poe-muted">{price.queryDescription}</p>}

      {price.tradeUrl && (
        <button className="btn-primary w-full" onClick={() => void window.api.openExternal(price.tradeUrl!)}>
          <ExternalLink size={15} /> Abrir no site de trade
        </button>
      )}

      {(price.cachedAgoSec !== undefined || price.tradeQuota) && (
        <p className="flex flex-wrap gap-x-3 text-[11px] text-poe-muted">
          {price.cachedAgoSec !== undefined && (
            <span>
              Resultado de{' '}
              {price.cachedAgoSec < 60
                ? `${price.cachedAgoSec} s`
                : `${Math.round(price.cachedAgoSec / 60)} min`}{' '}
              atrás (não gastou busca)
            </span>
          )}
          {price.tradeQuota && <QuotaText q={price.tradeQuota} />}
        </p>
      )}

      {price.notes.length > 0 && (
        <ul className="space-y-0.5 text-xs text-amber-200/80">
          {price.notes.map((n, i) => (
            <li key={i}>⚠ {n}</li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** Valor principal em destaque (Exalted grande, Divine ao lado). */
function Hero({ label, divine, exalted }: { label: string; divine?: number; exalted?: number }) {
  return (
    <div className="mb-2 border-b border-poe-border/60 pb-2">
      <div className="text-[11px] uppercase tracking-wider text-poe-muted">{label}</div>
      {divine === undefined ? (
        <div className="text-2xl text-poe-muted">—</div>
      ) : (
        <div className="flex flex-wrap items-baseline gap-x-2">
          <span className="text-2xl font-semibold text-poe-value">
            {formatCurrency(exalted ?? NaN, 'exalted')}
          </span>
          <span className="text-sm text-poe-muted">{formatCurrency(divine, 'divine')}</span>
        </div>
      )}
    </div>
  )
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-2 py-0.5">
      <span className="text-poe-muted">{label}</span>
      <span className="text-right">{children}</span>
    </div>
  )
}

function Listings({ listings }: { listings: PricedListing[] }) {
  const [copied, setCopied] = useState<number | null>(null)
  return (
    <section>
      <h3 className="mb-1 border-b border-poe-border text-xs uppercase tracking-wide text-poe-muted">
        Anúncios mais baratos
      </h3>
      <ul className="space-y-1">
        {listings.map((l, i) => (
          <li key={i} className="flex items-center justify-between gap-2 text-xs">
            <span>
              {l.amount} {l.currencyName}
              <span className="text-poe-muted"> ≈ {formatCurrency(l.exalted ?? NaN, 'exalted')}</span>
            </span>
            {!l.whisper && (
              <span
                className="text-poe-muted"
                title="Este vendedor usa compra instantânea: compre pelo site de trade."
              >
                compra instantânea
              </span>
            )}
            {l.whisper && (
              <button
                className="btn px-2 py-0.5"
                title="Copia a mensagem de compra. Cole no chat do jogo você mesmo."
                onClick={() => {
                  void window.api.copyText(l.whisper!)
                  setCopied(i)
                }}
              >
                {copied === i ? 'Copiado!' : 'Copiar mensagem'}
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

/** "Buscas no trade: 12 de 29 (5 min)" — fica amarelo perto do limite. */
function QuotaText({ q }: { q: NonNullable<PriceResult['tradeQuota']> }) {
  const left = Math.max(0, q.max - q.used)
  const period = q.periodSec >= 60 ? `${Math.round(q.periodSec / 60)} min` : `${q.periodSec} s`
  return (
    <span
      className={left <= 4 ? 'text-amber-300' : ''}
      title="Limite do trade da GGG (o app deixa 1 de folga)"
    >
      Buscas no trade: {left} sobrando de {q.max} ({period})
      {left === 0 && q.freeInSec > 0 && ` · libera em ${q.freeInSec} s`}
    </span>
  )
}
