/**
 * Código do Path of Building: é o XML da build comprimido com zlib e
 * codificado em base64 "seguro para URL" (usa "-" e "_" no lugar de "+" e "/").
 *
 * Conferido no código do PoB2 (ImportTab.lua):
 *   importar: Inflate(base64.decode(code:gsub("-","+"):gsub("_","/")))
 *   exportar: base64.encode(Deflate(xml)):gsub("+","-"):gsub("/","_")
 */
import { deflateSync, inflateSync } from 'node:zlib'

export class PobCodeError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'PobCodeError'
  }
}

export function decodePobCode(code: string): string {
  const clean = code.trim().replace(/\s+/g, '')
  if (!clean) throw new PobCodeError('Código vazio.')
  if (clean.startsWith('<')) return clean // já é XML (algumas ferramentas exportam assim)
  if (!/^[A-Za-z0-9+/=_-]+$/.test(clean)) {
    throw new PobCodeError('Isto não parece um código do Path of Building (caracteres inválidos).')
  }
  const base64 = clean.replace(/-/g, '+').replace(/_/g, '/')
  let xml: string
  try {
    xml = inflateSync(Buffer.from(base64, 'base64')).toString('utf8')
  } catch {
    throw new PobCodeError('Não consegui descompactar o código. Ele pode estar incompleto (copie de novo).')
  }
  if (!xml.includes('<PathOfBuilding')) {
    throw new PobCodeError('O código não contém uma build do Path of Building.')
  }
  return xml
}

export function encodePobCode(xml: string): string {
  return deflateSync(Buffer.from(xml, 'utf8')).toString('base64').replace(/\+/g, '-').replace(/\//g, '_')
}

/**
 * Reconhece links que entregam o código diretamente.
 * Por enquanto só pobb.in (o mesmo endereço que o próprio PoB2 usa para importar).
 * Links do poe.ninja NÃO são suportados: o poe.ninja proíbe uso dessa parte por terceiros.
 */
export type BuildLink = { site: 'pobbin'; id: string; downloadUrl: string }

export function parseBuildLink(input: string): BuildLink | undefined {
  const m = /^https?:\/\/pobb\.in\/(?:u\/[^/]+\/)?([A-Za-z0-9_-]+)\/?$/.exec(input.trim())
  if (m) return { site: 'pobbin', id: m[1]!, downloadUrl: `https://pobb.in/pob/${m[1]}` }
  return undefined
}

/** Mensagem explicando o que fazer com links de sites que não baixamos. */
export function unsupportedLinkHelp(input: string): string | undefined {
  const url = input.trim()
  if (/mobalytics\.gg/i.test(url)) {
    return 'Links do Mobalytics não são lidos pelo app. No guia, procure a seção "Build Planner Export" (ou "Export to PoB"), copie o código do Path of Building e cole aqui.'
  }
  if (/poe\.ninja|poe2\.ninja/i.test(url)) {
    return 'O poe.ninja não permite que outros apps usem a parte de builds. Na página do personagem, use o botão de copiar o código do Path of Building e cole o código aqui.'
  }
  if (/maxroll\.gg/i.test(url)) {
    return 'Links do Maxroll não são lidos pelo app. No planner do Maxroll, use a opção de exportar para o Path of Building e cole o código aqui.'
  }
  if (/^https?:\/\//i.test(url)) {
    return 'Link não reconhecido. Cole o código do Path of Building ou um link do pobb.in.'
  }
  return undefined
}
