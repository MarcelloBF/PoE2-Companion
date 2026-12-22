/**
 * Conversão entre currencies usando o exchange overview do poe.ninja.
 *
 * O poe.ninja cota tudo numa moeda primária (hoje Divine):
 *  - `lines[i].primaryValue`: quanto 1 unidade daquela currency vale em Divine.
 *  - `core.rates.exalted`:    quantos Exalted valem 1 Divine.
 *
 * Os IDs ("divine", "exalted", "chaos", "regal"...) são os mesmos que a API de
 * trade usa no preço dos anúncios, então dá para converter qualquer anúncio.
 */
import type { ExchangeOverview } from './poeNinja'

export interface CurrencyRates {
  /** Valor de 1 unidade em Divine, por ID de currency. */
  divinePerUnit: Map<string, number>
  /** Quantos Exalted valem 1 Divine. */
  exaltedPerDivine: number
  /** Nomes legíveis ("Exalted Orb") por ID. */
  names: Map<string, string>
}

export function buildRates(exchange: ExchangeOverview): CurrencyRates {
  const primary = exchange.core.primary
  const divinePerUnit = new Map<string, number>()

  // Se um dia a moeda primária deixar de ser Divine, convertemos tudo para Divine.
  const primaryToDivine =
    primary === 'divine' ? 1 : (exchange.lines.find((l) => l.id === 'divine')?.primaryValue ?? NaN)
  const divineInPrimary = primary === 'divine' ? 1 : 1 / primaryToDivine

  for (const line of exchange.lines) {
    if (line.primaryValue > 0) divinePerUnit.set(line.id, line.primaryValue / divineInPrimary)
  }
  divinePerUnit.set('divine', 1)

  // As taxas em core.rates (unidades por 1 primária) também valem: completam
  // o que faltar nas linhas.
  for (const [id, perPrimary] of Object.entries(exchange.core.rates)) {
    if (!divinePerUnit.has(id) && perPrimary > 0) divinePerUnit.set(id, 1 / perPrimary / divineInPrimary)
  }

  const exaltedValue = divinePerUnit.get('exalted')
  const names = new Map<string, string>()
  for (const item of [...exchange.core.items, ...exchange.items]) names.set(item.id, item.name)

  return {
    divinePerUnit,
    exaltedPerDivine: exaltedValue ? 1 / exaltedValue : NaN,
    names
  }
}

/** Converte `amount` unidades de `currencyId` para Divine (undefined se a currency for desconhecida). */
export function toDivine(rates: CurrencyRates, amount: number, currencyId: string): number | undefined {
  const perUnit = rates.divinePerUnit.get(currencyId)
  return perUnit === undefined ? undefined : amount * perUnit
}

export function divineToExalted(rates: CurrencyRates, divine: number): number {
  return divine * rates.exaltedPerDivine
}
