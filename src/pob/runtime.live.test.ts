/**
 * Teste real com o Path of Building 2 instalado. Só roda com POB_DIR definido:
 *   $env:POB_DIR="C:\caminho\do\PoB2"; npx vitest run src/pob/runtime.live.test.ts
 * Os arquivos headless são baixados (uma vez) para a pasta de cache em os.tmpdir().
 */
import { readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { ensureHeadlessFiles } from './headless'
import { checkPobFolder } from './locate'
import { PobRuntime } from './runtime'

const pobDir = process.env['POB_DIR']
const fixture = (name: string) => readFileSync(join(__dirname, '..', 'build', 'fixtures', name), 'utf8')

describe.skipIf(!pobDir)('PoB2 headless (real)', () => {
  it('inicia, carrega uma build e simula troca de item', { timeout: 120_000 }, async () => {
    const check = checkPobFolder(pobDir!)
    expect(check.ok).toBe(true)
    if (!check.ok) return
    const sources = await ensureHeadlessFiles(
      check.version,
      join(tmpdir(), 'poe2-companion-headless'),
      async (url) => {
        const res = await fetch(url)
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        return res.text()
      }
    )

    const xml = fixture('provisional-reference.xml')
    const t0 = Date.now()
    const pob = new PobRuntime(pobDir!, sources)
    const t1 = Date.now()
    const loaded = pob.loadBuild(xml)
    const t2 = Date.now()
    console.log(`init ${t1 - t0} ms, load ${t2 - t1} ms`, loaded.info, loaded.stats)
    expect(loaded.info.mainSkill).toBe('Frostbolt')
    expect(loaded.stats['Life']).toBeGreaterThan(0)

    // Anel com muita vida e resistência a fogo no lugar do anel 1.
    const ring = `Item Class: Rings
Rarity: Rare
Test Loop
Sapphire Ring
--------
Item Level: 80
--------
+25% to Cold Resistance (implicit)
--------
+150 to maximum Life
+45% to Fire Resistance`
    const swap = pob.swapItem('Ring 1', ring)
    console.log(
      'swap',
      swap.before['Life'],
      '->',
      swap.after['Life'],
      'fire',
      swap.before['FireResist'],
      '->',
      swap.after['FireResist']
    )
    expect(swap.after['Life']).toBeGreaterThan(swap.before['Life']!)
    // A troca não altera a build carregada.
    expect(pob.loadBuild(xml).stats['Life']).toBe(loaded.stats['Life'])
  })
})
