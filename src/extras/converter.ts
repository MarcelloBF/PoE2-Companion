/** Conversor de currency pelas cotações do poe.ninja (Fase 6). */
import type { CurrencyRates } from '../services/currencyRates'
import type { ConversionResult, CurrencyOption } from '../shared/extras'

/** Currencies com cotação, das mais valiosas para as mais baratas. */
export function currencyOptions(rates: CurrencyRates): CurrencyOption[] {
  const out: CurrencyOption[] = []
  for (const [id, divine] of rates.divinePerUnit) {
    if (!(divine > 0)) continue
    out.push({ id, name: rates.names.get(id) ?? id, divine })
  }
  return out.sort((a, b) => b.divine - a.divine || a.name.localeCompare(b.name))
}

export function convert(
  options: CurrencyOption[],
  amount: number,
  fromId: string,
  toId: string
): ConversionResult | undefined {
  const from = options.find((o) => o.id === fromId)
  const to = options.find((o) => o.id === toId)
  if (!from || !to || !Number.isFinite(amount)) return undefined
  const result = (amount * from.divine) / to.divine
  // A taxa é mostrada sempre como "1 da mais valiosa = N da mais barata".
  const [hi, lo] = from.divine >= to.divine ? [from, to] : [to, from]
  return { amount, from, to, result, rateText: `1 ${hi.name} = ${fmt(hi.divine / lo.divine)} ${lo.name}` }
}

function fmt(n: number): string {
  if (n >= 100) return String(Math.round(n))
  if (n >= 1) return String(Math.round(n * 100) / 100)
  return String(Number(n.toPrecision(3)))
}
