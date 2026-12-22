/**
 * Importa os mods da poe2wiki para src/data/crafting/mods.json.
 *
 * Uso:  node scripts/importMods.ts
 *
 * Faz poucas dezenas de requisições, com pausa de 1,5 s entre elas, e se identifica
 * no User-Agent. As sobrescritas do usuário (mods-overrides.json) ficam em outro
 * arquivo e nunca são tocadas aqui.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildModsFile, cargoQueryAll, IMPORT_QUERIES, type Fetcher } from '../src/crafting/importer.ts'

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'data', 'crafting', 'mods.json')
const UA = 'PoE2-Companion/0.1 (desktop app; mods importer)'

const fetcher: Fetcher = async (url) => {
  const res = await fetch(url, { headers: { 'User-Agent': UA } })
  if (!res.ok) throw new Error(`HTTP ${res.status} em ${url}`)
  return res.json()
}

async function main(): Promise<void> {
  const pause = () => new Promise<void>((r) => setTimeout(r, 1500))
  const step = async (label: string, q: (typeof IMPORT_QUERIES)[keyof typeof IMPORT_QUERIES]) => {
    const rows = await cargoQueryAll(fetcher, q, {
      onPage: (n) => process.stdout.write(`\r${label}: ${n} linhas`)
    })
    process.stdout.write('\n')
    await pause()
    return rows
  }
  const mods = await step('mods', IMPORT_QUERIES.mods)
  const stats = await step('mod_stats', IMPORT_QUERIES.stats)
  const weights = await step('mod_spawn_weights', IMPORT_QUERIES.weights)
  const bases = await step('bases', IMPORT_QUERIES.bases)
  const essences = await step('essências', IMPORT_QUERIES.essences)
  const versionRows = await cargoQueryAll(fetcher, IMPORT_QUERIES.version, { pageSize: 1, maxRows: 1 })

  const file = buildModsFile(
    { mods, stats, weights, bases, essences, version: versionRows[0] },
    new Date().toISOString()
  )
  mkdirSync(dirname(OUT), { recursive: true })
  writeFileSync(OUT, JSON.stringify(file), 'utf8')
  const unmatched = file.essences.flatMap((e) => e.outcomes).filter((o) => !o.modId).length
  console.log(
    `OK: ${file.mods.length} mods, ${file.bases.length} bases, ${file.essences.length} essências ` +
      `(${unmatched} resultados de essência sem mod correspondente) · patch ${file.dataVersion.patch}`
  )
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
