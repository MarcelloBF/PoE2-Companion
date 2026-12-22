import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { ensureHeadlessFiles, headlessUrl } from './headless'
import { candidatePobFolders, checkPobFolder, detectPobFolder, parseManifestVersion } from './locate'

function fakePob(
  root: string,
  manifest = '<PoBVersion><Version number="0.27.0" platform="win32" branch="master" /></PoBVersion>'
) {
  mkdirSync(join(root, 'Modules'), { recursive: true })
  writeFileSync(join(root, 'lua51.dll'), '')
  writeFileSync(join(root, 'Launch.lua'), '')
  writeFileSync(join(root, 'Modules', 'Main.lua'), '')
  writeFileSync(join(root, 'Path of Building-PoE2.exe'), '')
  writeFileSync(join(root, 'manifest.xml'), manifest)
  return root
}

describe('pasta do PoB2', () => {
  it('lê a versão do manifest', () => {
    expect(parseManifestVersion('<Version number="0.27.0" platform="win32" />')).toBe('0.27.0')
    expect(parseManifestVersion('<x/>')).toBeUndefined()
  })

  it('valida uma pasta completa e aponta o que falta', () => {
    const ok = fakePob(mkdtempSync(join(tmpdir(), 'pob-')))
    expect(checkPobFolder(ok)).toEqual({ ok: true, version: '0.27.0' })
    const empty = mkdtempSync(join(tmpdir(), 'pob-'))
    const bad = checkPobFolder(empty)
    expect(bad.ok).toBe(false)
    expect(!bad.ok && bad.error).toMatch(/lua51\.dll/)
  })

  it('procura nos lugares comuns de instalação', () => {
    const appdata = mkdtempSync(join(tmpdir(), 'appdata-'))
    expect(candidatePobFolders({ APPDATA: appdata })).toContain(
      join(appdata, 'Path of Building Community (PoE2)')
    )
    expect(detectPobFolder({ APPDATA: appdata })).toBeUndefined()
    fakePob(join(appdata, 'Path of Building Community (PoE2)'))
    expect(detectPobFolder({ APPDATA: appdata })).toBe(join(appdata, 'Path of Building Community (PoE2)'))
  })
})

describe('arquivos headless', () => {
  it('baixa da mesma versão do PoB e guarda em cache', async () => {
    const cache = mkdtempSync(join(tmpdir(), 'headless-'))
    const asked: string[] = []
    const fetchText = async (url: string) => (asked.push(url), `-- ${url}\nfunction x() end`)
    const a = await ensureHeadlessFiles('0.27.0', cache, fetchText)
    const b = await ensureHeadlessFiles('0.27.0', cache, fetchText)
    expect(asked).toEqual([
      headlessUrl('0.27.0', 'HeadlessWrapper.lua'),
      headlessUrl('0.27.0', '_SimpleGraphic.def.lua')
    ])
    expect(asked[0]).toBe(
      'https://raw.githubusercontent.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/v0.27.0/src/HeadlessWrapper.lua'
    )
    expect(b).toEqual(a)
  })

  it('recusa download vazio', async () => {
    const cache = mkdtempSync(join(tmpdir(), 'headless-'))
    await expect(ensureHeadlessFiles('0.27.0', cache, async () => '404: Not Found')).rejects.toThrow(
      /inválido/
    )
  })
})
