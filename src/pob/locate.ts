/**
 * Encontra e valida a pasta do Path of Building 2 instalado pelo usuário.
 *
 * O app não traz o PoB junto: ele usa o PoB2 que você já tem instalado
 * (ou um portátil), lendo os arquivos Lua e o lua51.dll dessa pasta.
 */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

/** Arquivos que precisam existir numa pasta válida do PoB2. */
export const POB_REQUIRED_FILES = ['lua51.dll', 'Launch.lua', 'Modules/Main.lua', 'manifest.xml'] as const

export type PobFolderCheck = { ok: true; version: string } | { ok: false; error: string }

/** Lê a versão em manifest.xml: <Version number="0.27.0" .../> */
export function parseManifestVersion(manifestXml: string): string | undefined {
  return /<Version\s+number="([^"]+)"/.exec(manifestXml)?.[1]
}

export function checkPobFolder(folder: string): PobFolderCheck {
  if (!folder) return { ok: false, error: 'Pasta não informada.' }
  const missing = POB_REQUIRED_FILES.filter((f) => !existsSync(join(folder, f)))
  if (missing.length) {
    return {
      ok: false,
      error: `Esta pasta não parece ser do Path of Building 2 (faltam: ${missing.join(', ')}).`
    }
  }
  const manifest = readFileSync(join(folder, 'manifest.xml'), 'utf8')
  if (!/PathOfBuilding-PoE2|PoE2/i.test(manifest) && !existsSync(join(folder, 'Path of Building-PoE2.exe'))) {
    return { ok: false, error: 'Esta pasta parece ser do Path of Building do PoE1, não do PoE2.' }
  }
  const version = parseManifestVersion(manifest)
  if (!version) return { ok: false, error: 'Não encontrei a versão do PoB2 em manifest.xml.' }
  return { ok: true, version }
}

/** Lugares onde o instalador ou o usuário costumam colocar o PoB2. */
export function candidatePobFolders(env: Record<string, string | undefined> = process.env): string[] {
  const names = ['Path of Building Community (PoE2)', 'Path of Building (PoE2)', 'PathOfBuilding-PoE2']
  const roots = [
    env['APPDATA'],
    env['LOCALAPPDATA'] && join(env['LOCALAPPDATA'], 'Programs'),
    env['LOCALAPPDATA'],
    env['ProgramFiles'],
    env['ProgramFiles(x86)'],
    env['ProgramData']
  ].filter((r): r is string => !!r)
  return roots.flatMap((root) => names.map((n) => join(root, n)))
}

/** Primeira pasta válida entre os lugares comuns, se houver. */
export function detectPobFolder(env: Record<string, string | undefined> = process.env): string | undefined {
  return candidatePobFolders(env).find((f) => checkPobFolder(f).ok)
}
