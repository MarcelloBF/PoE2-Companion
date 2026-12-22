/**
 * Funções para transformar uma linha de mod em "template" + valores.
 *
 * Exemplo: "+33(31-35)% to Fire Resistance"
 *   -> template "#% to Fire Resistance", values [33], ranges [{min:31,max:35}]
 *
 * O template é a chave usada para (1) achar a tradução em português e
 * (2) achar o ID do filtro na lista de stats do trade.
 */

/** Remove a marcação de links do texto da GGG: "[Resistances|Fire Resistance]" -> "Fire Resistance". */
export function stripMarkup(text: string): string {
  return text.replace(/\[([^\]|]+)\|([^\]]+)\]/g, '$2').replace(/\[([^\]]+)\]/g, '$1')
}

const NUMBER = String.raw`\d+(?:\.\d+)?`
/** Número seguido da faixa do modo avançado: "33(31-35)". A faixa pode ter negativos: "-5(-10--5)". */
const VALUE_WITH_RANGE = new RegExp(String.raw`(-?${NUMBER})\((-?${NUMBER})-(-?${NUMBER})\)`, 'g')
/**
 * Número com sinal opcional, sem estar colado a letras (evita pegar "T1").
 * O grupo opcional ⟨n⟩ é a marca deixada no passo 1 indicando qual faixa
 * pertence a este número.
 */
const SIGNED_NUMBER = new RegExp(String.raw`(?<![A-Za-z])([+-]?)(${NUMBER})(?:⟨(\d+)⟩)?`, 'g')

export interface TemplateResult {
  text: string
  template: string
  values: number[]
  ranges: Array<{ min: number; max: number } | null>
}

/**
 * Converte uma linha de mod (já sem marcadores como "(implicit)") em template.
 * O sinal "+" é retirado do template porque a lista de stats do trade usa
 * "# to maximum Life" (sem "+"), mas o valor numérico guarda o sinal.
 */
export function toTemplate(rawLine: string): TemplateResult {
  const clean = stripMarkup(rawLine).trim()

  // 1) Tira as faixas "(min-max)" e deixa uma marca ⟨i⟩ colada ao número,
  //    para saber depois a qual número cada faixa pertence.
  const foundRanges: Array<{ min: number; max: number }> = []
  const marked = clean.replace(VALUE_WITH_RANGE, (_m, value: string, min: string, max: string) => {
    foundRanges.push({ min: Number(min), max: Number(max) })
    return `${value}⟨${foundRanges.length - 1}⟩`
  })

  // 2) Troca cada número por "#", guardando valor e faixa.
  const values: number[] = []
  const ranges: Array<{ min: number; max: number } | null> = []
  const template = marked.replace(SIGNED_NUMBER, (_m, sign: string, num: string, rangeIdx?: string) => {
    values.push(Number(sign === '-' ? `-${num}` : num))
    ranges.push(rangeIdx !== undefined ? (foundRanges[Number(rangeIdx)] ?? null) : null)
    return '#'
  })

  return { text: marked.replace(/⟨\d+⟩/g, ''), template, values, ranges }
}

/** Normaliza um texto de stat do trade para comparar com nossos templates ("+#%" -> "#%"). */
export function normalizeStatText(text: string): string {
  return stripMarkup(text).replace(/[+-]#/g, '#').trim()
}
