/**
 * Arquivos do modo "headless" (sem janela) do PoB2.
 *
 * O PoB instalado não traz esses dois arquivos: eles ficam no repositório oficial
 * (PathOfBuildingCommunity/PathOfBuilding-PoE2, pasta src/). Baixamos uma vez, da
 * MESMA versão do PoB instalado, e guardamos em cache local.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export const HEADLESS_FILES = ['HeadlessWrapper.lua', '_SimpleGraphic.def.lua'] as const

export interface HeadlessSources {
  wrapper: string
  simpleGraphicDef: string
}

export function headlessUrl(version: string, file: string): string {
  return `https://raw.githubusercontent.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/v${version}/src/${file}`
}

export async function ensureHeadlessFiles(
  version: string,
  cacheRoot: string,
  fetchText: (url: string) => Promise<string>
): Promise<HeadlessSources> {
  const dir = join(cacheRoot, `v${version}`)
  mkdirSync(dir, { recursive: true })
  const read = async (file: string): Promise<string> => {
    const path = join(dir, file)
    if (existsSync(path)) return readFileSync(path, 'utf8')
    const text = await fetchText(headlessUrl(version, file))
    if (!text.includes('function')) throw new Error(`Arquivo ${file} baixado está vazio ou inválido.`)
    writeFileSync(path, text, 'utf8')
    return text
  }
  return {
    wrapper: await read('HeadlessWrapper.lua'),
    simpleGraphicDef: await read('_SimpleGraphic.def.lua')
  }
}
