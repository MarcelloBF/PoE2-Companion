/**
 * Aba "Personagem": as builds importadas, o que melhorar e a árvore de passivas.
 */
import { useState } from 'react'
import { SubTabs } from '../components/SubTabs'
import { TreePanel } from '../components/tree/TreePanel'
import { BuildsPage } from './BuildsPage'
import { UpgradePage } from './UpgradePage'

export type CharacterSub = 'builds' | 'upgrade' | 'tree'
const SUBS: Array<{ id: CharacterSub; label: string }> = [
  { id: 'builds', label: 'Minhas builds' },
  { id: 'upgrade', label: 'O que melhorar' },
  { id: 'tree', label: 'Árvore' }
]

export function CharacterPage(props: { initialSub?: CharacterSub }): React.JSX.Element {
  const [sub, setSub] = useState<CharacterSub>(props.initialSub ?? 'builds')
  return (
    <div className="space-y-4">
      <SubTabs tabs={SUBS} value={sub} onChange={setSub} />
      {sub === 'builds' && <BuildsPage />}
      {sub === 'upgrade' && <UpgradePage />}
      {sub === 'tree' && <TreePanel />}
    </div>
  )
}
