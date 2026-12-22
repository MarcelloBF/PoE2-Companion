/**
 * Árvore de passivas: lê o tree.json da pasta do Path of Building 2 (arquivo local) na versão
 * usada pela build e junta com os nós pegos pelo personagem e pela referência.
 */
import { existsSync, readdirSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { BuildStore } from '../build/buildStore'
import {
  buildTreeLayout,
  parseTreeSpec,
  weaponSetsOf,
  type RawTree,
  type TreeSpec
} from '../build/passiveTree'
import type { BuildSlotItem } from '../build/types'
import type { BuildRole } from '../build/types'
import type { PassiveTreeData, TreeAllocation } from '../shared/tree'

export class TreeService {
  private raw = new Map<string, RawTree>()

  constructor(
    private readonly store: BuildStore,
    private readonly pobFolder: () => string | undefined
  ) {}

  async get(): Promise<PassiveTreeData> {
    const warnings: string[] = []
    const specs: Partial<Record<BuildRole, { name: string; spec: TreeSpec; slots: BuildSlotItem[] }>> = {}
    for (const role of ['character', 'reference'] as const) {
      const active = this.store.active(role)
      if (!active) continue
      const spec = active.build.pobXml ? parseTreeSpec(active.build.pobXml) : undefined
      if (spec) specs[role] = { name: active.build.name, spec, slots: active.build.slots }
      else warnings.push(`A build "${active.build.name}" não tem árvore (importe pelo código do PoB).`)
    }
    if (!specs.character && !specs.reference)
      return {
        warnings,
        error: 'Importe seu personagem ou uma build de referência (código do PoB) para ver a árvore.'
      }

    const folder = this.pobFolder()
    if (!folder)
      return {
        warnings,
        error:
          'Para desenhar a árvore o app usa os arquivos do Path of Building 2 instalado. Instale o PoB2 ou escolha a pasta em Configurações → Avançado.'
      }

    const main = specs.character ?? specs.reference!
    const version = this.pickVersion(folder, main.spec.treeVersion)
    if (!version) return { warnings, error: `Não achei a pasta TreeData no Path of Building (${folder}).` }
    if (main.spec.treeVersion && version !== main.spec.treeVersion)
      warnings.push(
        `A build usa a árvore ${main.spec.treeVersion}, mas o seu PoB só tem a ${version}. Atualize o PoB.`
      )
    if (
      specs.character &&
      specs.reference &&
      specs.character.spec.treeVersion !== specs.reference.spec.treeVersion
    )
      warnings.push(
        'Seu personagem e a referência usam versões diferentes da árvore; alguns nós podem não bater.'
      )

    const raw = await this.load(folder, version)
    const layout = buildTreeLayout(raw, {
      version,
      ...(main.spec.ascendancyInternalId ? { ascendancyInternalId: main.spec.ascendancyInternalId } : {})
    })
    const alloc = (s?: {
      name: string
      spec: TreeSpec
      slots: BuildSlotItem[]
    }): TreeAllocation | undefined =>
      s && {
        buildName: s.name,
        nodes: s.spec.nodes,
        weaponSets: s.spec.weaponSets,
        weaponSetInfo: weaponSetsOf(s.slots, s.spec, layout)
      }
    const character = alloc(specs.character)
    const reference = alloc(specs.reference)
    return {
      layout,
      ...(character ? { character } : {}),
      ...(reference ? { reference } : {}),
      source: `Path of Building 2 · árvore ${version.replace('_', '.')}`,
      warnings
    }
  }

  /** A versão pedida, se existir; senão a mais nova instalada. */
  private pickVersion(folder: string, wanted?: string): string | undefined {
    const dir = join(folder, 'TreeData')
    if (!existsSync(dir)) return undefined
    const versions = readdirSync(dir).filter(
      (v) => /^\d+_\d+$/.test(v) && existsSync(join(dir, v, 'tree.json'))
    )
    if (wanted && versions.includes(wanted)) return wanted
    return versions.sort((a, b) => {
      const [a1, a2] = a.split('_').map(Number)
      const [b1, b2] = b.split('_').map(Number)
      return b1! - a1! || b2! - a2!
    })[0]
  }

  private async load(folder: string, version: string): Promise<RawTree> {
    const key = `${folder}|${version}`
    let raw = this.raw.get(key)
    if (!raw) {
      raw = JSON.parse(await readFile(join(folder, 'TreeData', version, 'tree.json'), 'utf8')) as RawTree
      this.raw.set(key, raw)
    }
    return raw
  }
}
