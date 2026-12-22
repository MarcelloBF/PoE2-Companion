/**
 * Importação de builds: decide o que foi colado/escolhido e devolve um ImportedBuild.
 *
 * Aceita (regra 6: nada de scraping de páginas):
 *  - código do Path of Building colado;
 *  - link do pobb.in (baixa o código pelo mesmo endereço que o próprio PoB2 usa);
 *  - arquivo .build do Build Planner do jogo (ou outro arquivo com código PoB / XML).
 */
import { parseBuildFile } from './buildFile'
import { decodePobCode, parseBuildLink, unsupportedLinkHelp } from './pobCode'
import { parsePobXml } from './pobXml'
import type { ImportedBuild } from './types'

export interface ImportDeps {
  /** Baixa um texto (usado só para pobb.in). */
  fetchText(url: string): Promise<string>
}

export class BuildImportError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'BuildImportError'
  }
}

function nameFromXml(xml: string): string | undefined {
  // Builds do PoB não têm um nome no XML; usamos classe + skill como nome padrão.
  return /ascendClassName="([^"]+)"/.exec(xml)?.[1] ?? /className="([^"]+)"/.exec(xml)?.[1]
}

function fromCode(code: string, source: ImportedBuild['source']): ImportedBuild {
  const xml = decodePobCode(code)
  const build = parsePobXml(xml, nameFromXml(xml) ?? 'Build importada')
  build.source = source
  build.pobXml = xml
  if (build.mainSkill) build.name = `${build.mainSkill} ${build.ascendancy ?? build.className ?? ''}`.trim()
  return build
}

export async function importFromText(text: string, deps: ImportDeps): Promise<ImportedBuild> {
  const value = text.trim()
  if (!value) throw new BuildImportError('Cole um código do Path of Building ou um link do pobb.in.')

  const link = parseBuildLink(value)
  if (link) {
    let code: string
    try {
      code = await deps.fetchText(link.downloadUrl)
    } catch {
      throw new BuildImportError(
        'Não consegui baixar a build do pobb.in. Confira o link ou cole o código direto.'
      )
    }
    return fromCode(code, 'pobbin')
  }

  const help = unsupportedLinkHelp(value)
  if (help) throw new BuildImportError(help)

  if (value.startsWith('{')) return parseBuildFile(value)
  return fromCode(value, 'pob-code')
}

export function importFromFile(fileName: string, content: string): ImportedBuild {
  const text = content.replace(/^\uFEFF/, '').trim()
  if (/\.build$/i.test(fileName) || text.startsWith('{')) return parseBuildFile(text, fileName)
  return fromCode(text, 'pob-code')
}
