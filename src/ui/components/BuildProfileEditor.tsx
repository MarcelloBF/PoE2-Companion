/**
 * Editor do perfil de valor (buildProfile): quanto cada mod importa para a build de referência.
 * O agente de upgrade (Fase 3) usa estes pesos para dar nota aos itens.
 */
import { useEffect, useState } from 'react'
import type { BuildProfile } from '../../shared/build'

export function BuildProfileEditor(): React.JSX.Element | null {
  const [profile, setProfile] = useState<BuildProfile>()
  const [loaded, setLoaded] = useState(false)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    void window.api.getBuildProfile().then((p) => {
      setProfile(p)
      setLoaded(true)
    })
  }, [])

  if (!loaded) return null
  if (!profile) return null

  function setWeight(index: number, weight: number) {
    setSaved(false)
    setProfile((p) => p && { ...p, weights: p.weights.map((w, i) => (i === index ? { ...w, weight } : w)) })
  }

  return (
    <section className="panel">
      <div className="mb-2 flex flex-wrap items-center gap-3">
        <h2 className="font-display text-lg text-poe-gold">O que importa na build — {profile.buildName}</h2>
        <span className="text-xs text-poe-muted">
          {profile.edited ? 'editado por você' : 'gerado a partir da referência'}
        </span>
      </div>
      <p className="mb-3 text-xs text-poe-muted">
        Quanto cada mod vale para esta build: 0 = ignorar, 1 = normal, 2 ou mais = muito importante. Gerado a
        partir dos mods que aparecem nos itens da referência; ajuste como quiser. Será usado pelo agente de
        upgrade.
      </p>
      <div className="grid gap-x-6 gap-y-1 md:grid-cols-2">
        {profile.weights.map((w, i) => (
          <label key={w.template} className="flex items-center gap-2 text-sm">
            <input
              type="number"
              min={0}
              max={10}
              step={0.5}
              value={w.weight}
              onChange={(e) => setWeight(i, Number(e.target.value))}
              className="w-16 rounded border border-poe-border bg-black/40 px-1 py-0.5 text-right"
            />
            <span className={w.weight === 0 ? 'text-poe-muted line-through' : ''} title={w.template}>
              {w.label}
            </span>
            {w.cap !== undefined && <span className="text-xs text-poe-muted">(até {w.cap}%)</span>}
          </label>
        ))}
      </div>
      <div className="mt-3 flex items-center gap-3">
        <button
          className="btn-primary"
          onClick={() =>
            void window.api.saveBuildProfile(profile).then((p) => {
              setProfile(p)
              setSaved(true)
            })
          }
        >
          Salvar perfil
        </button>
        <button
          className="text-sm text-poe-muted hover:text-poe-text"
          onClick={() => void window.api.resetBuildProfile().then((p) => (setProfile(p), setSaved(false)))}
        >
          Gerar de novo a partir da referência
        </button>
        {saved && <span className="text-sm text-green-400">Salvo.</span>}
      </div>
    </section>
  )
}
