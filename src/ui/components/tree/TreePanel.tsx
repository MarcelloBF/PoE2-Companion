/**
 * Sub-aba Personagem → Árvore: carrega a árvore do PoB2 e mostra o desenho.
 */
import { useEffect, useState } from 'react'
import type { PassiveTreeData } from '../../../shared/tree'
import { PassiveTreeView } from './PassiveTreeView'
import { WeaponSets } from './WeaponSets'

export function TreePanel({ compact = false }: { compact?: boolean }): React.JSX.Element {
  const [data, setData] = useState<PassiveTreeData>()

  useEffect(() => {
    void window.api.passiveTree().then(setData)
  }, [])

  if (!data) return <p className="text-sm text-poe-muted">Carregando a árvore…</p>
  if (data.error || !data.layout) return <p className="panel text-sm text-poe-muted">{data.error}</p>

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-poe-muted">
        {data.character && (
          <span>
            Você: <b className="text-poe-text">{data.character.buildName}</b> ({data.character.nodes.length}{' '}
            nós)
          </span>
        )}
        {data.reference && (
          <span>
            Referência: <b className="text-poe-text">{data.reference.buildName}</b> (
            {data.reference.nodes.length} nós)
          </span>
        )}
        <span className="ml-auto">{data.source}</span>
      </div>
      {data.warnings.map((w, i) => (
        <p key={i} className="text-xs text-amber-300">
          {w}
        </p>
      ))}
      <PassiveTreeView data={data} compact={compact} />
      <p className="text-[11px] text-poe-muted">
        Arraste para mover, use a rodinha para zoom, passe o mouse num nó para ver o efeito.{' '}
        {!compact && 'Clique num nome da lista para ir até ele.'}
      </p>
      <WeaponSets data={data} compact={compact} />
    </div>
  )
}
