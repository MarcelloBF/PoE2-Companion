/**
 * Aba "Preço": consultar um item, mercado (cotações e mais negociados), histórico das consultas, conversor de currency e wishlist.
 */
import { useState } from 'react'
import { SubTabs } from '../components/SubTabs'
import { Converter, History, Wishlist } from '../components/extras/ExtrasParts'
import { Market } from '../components/extras/Market'
import { PriceCheckPage } from './PriceCheckPage'

export type PriceSub = 'check' | 'market' | 'history' | 'convert' | 'wish'
const SUBS: Array<{ id: PriceSub; label: string }> = [
  { id: 'check', label: 'Consultar' },
  { id: 'market', label: 'Mercado' },
  { id: 'history', label: 'Histórico' },
  { id: 'convert', label: 'Conversor' },
  { id: 'wish', label: 'Wishlist' }
]

export function PricePage(props: { hotkey: string; initialSub?: PriceSub }): React.JSX.Element {
  const [sub, setSub] = useState<PriceSub>(props.initialSub ?? 'check')
  return (
    <div className="space-y-4">
      <SubTabs tabs={SUBS} value={sub} onChange={setSub} />
      {sub === 'check' && <PriceCheckPage hotkey={props.hotkey} />}
      {sub === 'market' && <Market />}
      {sub === 'history' && <History />}
      {sub === 'convert' && <Converter />}
      {sub === 'wish' && <Wishlist />}
    </div>
  )
}
