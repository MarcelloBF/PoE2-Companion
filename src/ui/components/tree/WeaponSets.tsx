/**
 * Weapon sets: as armas de cada set e os pontos de passiva pegos só naquele set
 * (numeração do Path of Building: 1, 2 e 3 — o 3º vem de efeitos como o do Master at Arms).
 */
import type { PassiveTreeData, TreeAllocation, WeaponSetInfo } from '../../../shared/tree'

/** Cor de cada weapon set (a mesma do anel na árvore). */
export const WEAPON_SET_COLORS: Record<number, string> = { 1: '#22d3ee', 2: '#a78bfa', 3: '#f472b6' }
export const weaponSetColor = (set: number): string => WEAPON_SET_COLORS[set] ?? '#94a3b8'

export function WeaponSets({ data, compact = false }: { data: PassiveTreeData; compact?: boolean }) {
  const builds = [
    data.character && { label: 'Você', alloc: data.character },
    data.reference && { label: 'Referência', alloc: data.reference }
  ].filter((b): b is { label: string; alloc: TreeAllocation } => !!b && b.alloc.weaponSetInfo.length > 0)

  if (builds.length === 0)
    return (
      <p className="text-xs text-poe-muted">
        Nenhum weapon set na build importada (sem pontos de passiva por set nem arma no swap).
      </p>
    )

  return (
    <section className="space-y-2">
      <h3 className="font-display text-base text-poe-gold">Weapon sets</h3>
      <div className={`grid gap-3 ${compact || builds.length === 1 ? 'grid-cols-1' : 'grid-cols-2'}`}>
        {builds.map((b) => (
          <div key={b.label} className="space-y-2">
            <div className="text-xs text-poe-muted">
              {b.label}: <b className="text-poe-text">{b.alloc.buildName}</b>
            </div>
            {b.alloc.weaponSetInfo.map((s) => (
              <SetCard key={s.set} info={s} compact={compact} />
            ))}
          </div>
        ))}
      </div>
      <p className="text-[11px] text-poe-muted">
        Pontos de weapon set só valem com aquele set equipado (no jogo, troque com a tecla de swap). Na
        árvore, os nós de cada set aparecem com um anel da cor do set.
      </p>
    </section>
  )
}

function SetCard({ info, compact }: { info: WeaponSetInfo; compact: boolean }) {
  const color = weaponSetColor(info.set)
  const important = info.nodes.filter((n) => n.kind !== 'normal' && n.kind !== 'attribute')
  const shown = compact ? important.slice(0, 6) : important
  return (
    <div className="rounded-lg border bg-black/20 p-2.5 text-sm" style={{ borderColor: `${color}66` }}>
      <div className="flex items-center gap-2">
        <span className="h-2.5 w-2.5 rounded-full" style={{ background: color }} />
        <span className="font-semibold" style={{ color }}>
          Weapon set {info.set}
        </span>
        <span className="ml-auto text-xs text-poe-muted">{info.points} ponto(s) de passiva</span>
      </div>
      {info.weapons.length > 0 ? (
        <ul className="mt-1 text-xs">
          {info.weapons.map((w, i) => (
            <li key={i}>
              <span className="text-poe-muted">{w.slot}:</span> {w.name}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-1 text-xs text-poe-muted">Sem arma cadastrada neste set na build.</p>
      )}
      {shown.length > 0 && (
        <div className="mt-1.5 flex flex-wrap gap-1">
          {shown.map((n) => (
            <span key={n.id} className="chip text-poe-text">
              {n.kind === 'keystone' ? '◆ ' : ''}
              {n.name}
            </span>
          ))}
          {important.length > shown.length && (
            <span className="chip">+{important.length - shown.length}</span>
          )}
        </div>
      )}
    </div>
  )
}
