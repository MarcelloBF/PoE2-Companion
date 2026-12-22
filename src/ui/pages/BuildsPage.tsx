/**
 * Aba "Builds" (Fase 2): importar builds, ver o painel de status,
 * a lista "o que falta" (com custo sob demanda) e editar o perfil de valor.
 */
import { useCallback, useEffect, useState } from 'react'
import type { BuildComparison, BuildRole, ImportInput, SavedBuildInfo } from '../../shared/build'
import { BuildImport } from '../components/BuildImport'
import { BuildProfileEditor } from '../components/BuildProfileEditor'
import { BuildStatus } from '../components/BuildStatus'
import { PobPanel } from '../components/PobPanel'
import { WeaponSets } from '../components/tree/WeaponSets'
import type { PassiveTreeData } from '../../shared/tree'

export function BuildsPage(): React.JSX.Element {
  const [builds, setBuilds] = useState<SavedBuildInfo[]>([])
  const [comparison, setComparison] = useState<BuildComparison>()
  const [profileKey, setProfileKey] = useState(0)
  const [tree, setTree] = useState<PassiveTreeData>()

  const load = useCallback(
    () => Promise.all([window.api.listBuilds(), window.api.compareBuilds(), window.api.passiveTree()]),
    []
  )

  const refresh = useCallback(async () => {
    const [list, cmp, t] = await load()
    setBuilds(list)
    setComparison(cmp)
    setTree(t)
    setProfileKey((k) => k + 1)
  }, [load])

  useEffect(() => {
    void load().then(([list, cmp, t]) => {
      setBuilds(list)
      setComparison(cmp)
      setTree(t)
    })
  }, [load])

  async function onImport(input: ImportInput, role: BuildRole): Promise<string | undefined> {
    const res = await window.api.importBuild(input, role)
    if (res.error) return res.error
    await refresh()
    return undefined
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-2">
        <BuildImport onImport={onImport} />
        <SavedBuilds builds={builds} onChange={refresh} />
      </div>
      {comparison && <BuildStatus comparison={comparison} />}
      {tree?.layout && (
        <div className="panel">
          <WeaponSets data={tree} />
        </div>
      )}
      <PobPanel builds={builds} onChange={refresh} />
      <BuildProfileEditor key={profileKey} />
    </div>
  )
}

function SavedBuilds({ builds, onChange }: { builds: SavedBuildInfo[]; onChange: () => Promise<void> }) {
  const roles: { role: BuildRole; title: string }[] = [
    { role: 'reference', title: 'Builds de referência' },
    { role: 'character', title: 'Meu personagem' }
  ]
  return (
    <section className="space-y-4 panel">
      {roles.map(({ role, title }) => {
        const list = builds.filter((b) => b.role === role)
        return (
          <div key={role}>
            <h3 className="mb-2 font-display text-poe-gold">{title}</h3>
            {list.length === 0 ? (
              <p className="text-sm text-poe-muted">Nenhuma importada ainda.</p>
            ) : (
              <ul className="space-y-1">
                {list.map((b) => (
                  <li key={b.id} className="flex items-center gap-2 text-sm">
                    <input
                      type="radio"
                      name={`active-${role}`}
                      checked={b.active}
                      title="Usar esta na comparação"
                      onChange={() => void window.api.setActiveBuild(b.id).then(onChange)}
                    />
                    <span className={b.active ? 'text-poe-text' : 'text-poe-muted'}>
                      {b.name}
                      <span className="text-poe-muted">
                        {' '}
                        ·{' '}
                        {[b.ascendancy ?? b.className, b.level && `nível ${b.level}`]
                          .filter(Boolean)
                          .join(', ')}
                        {!b.hasStats && ' · sem stats'}
                      </span>
                    </span>
                    <button
                      className="ml-auto text-xs text-poe-muted hover:text-red-400"
                      onClick={() => void window.api.deleteBuild(b.id).then(onChange)}
                    >
                      remover
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {list
              .filter((b) => b.active)
              .flatMap((b) => b.warnings)
              .map((w) => (
                <p key={w} className="mt-1 text-xs text-amber-400/80">
                  ⚠ {w}
                </p>
              ))}
          </div>
        )
      })}
    </section>
  )
}
