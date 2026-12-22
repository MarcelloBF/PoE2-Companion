/**
 * Perfil de valor (buildProfile): uma lista "mod -> peso" que diz o que vale
 * a pena num item para esta build. É o ponto de partida do agente de upgrade (Fase 3).
 *
 * Como o perfil inicial é gerado (tudo a partir dos itens da build de referência,
 * nada inventado):
 *  - cada tipo de mod que aparece nos itens da referência entra com peso 1;
 *  - mods que aparecem em 3 ou mais slots ganham peso 1,5 (a build "pede" muito);
 *  - a defesa principal (vida ou escudo de energia, o que a referência tiver mais) ganha peso 2;
 *  - resistências elementais ganham limite (cap) de 75%.
 * O usuário pode mudar qualquer peso; depois de editado, o app não sobrescreve.
 */
import type { BuildProfile, ProfileWeight } from '../shared/build'
import { RES_CAP } from './compare'
import type { ImportedBuild } from './types'

const ELEMENTAL_RES =
  /^#% to (Fire|Cold|Lightning) Resistance$|^#% to all Elemental Resistances$|^#% to (Fire|Cold|Lightning) and (Fire|Cold|Lightning) Resistances$/

export function generateProfile(
  build: ImportedBuild,
  buildId: number,
  label: (template: string) => string = (t) => t,
  now = Date.now()
): BuildProfile {
  const slotsByTemplate = new Map<string, Set<string>>()
  for (const { slot, item } of build.slots) {
    if (!item) continue
    for (const mod of [...item.implicits, ...item.explicits, ...item.runeMods]) {
      const set = slotsByTemplate.get(mod.template) ?? new Set<string>()
      set.add(slot)
      slotsByTemplate.set(mod.template, set)
    }
  }

  const life = build.stats['Life'] ?? 0
  const es = build.stats['EnergyShield'] ?? 0
  const mainDefense = es > life ? '# to maximum Energy Shield' : '# to maximum Life'

  const weights: ProfileWeight[] = [...slotsByTemplate.entries()].map(([template, slots]) => {
    let weight = slots.size >= 3 ? 1.5 : 1
    if (template === mainDefense) weight = 2
    const w: ProfileWeight = { template, label: label(template), weight }
    if (ELEMENTAL_RES.test(template)) w.cap = RES_CAP
    return w
  })
  weights.sort((a, b) => b.weight - a.weight || a.label.localeCompare(b.label))

  return { buildId, buildName: build.name, weights, edited: false, updatedAt: now }
}

/** Valida e limpa um perfil vindo da interface (pesos entre 0 e 10). */
export function normalizeProfile(profile: BuildProfile, now = Date.now()): BuildProfile {
  const seen = new Set<string>()
  const weights = profile.weights
    .filter((w) => w.template && !seen.has(w.template) && seen.add(w.template))
    .map((w) => {
      const clean: ProfileWeight = {
        template: w.template,
        label: w.label || w.template,
        weight: Math.min(10, Math.max(0, Number.isFinite(w.weight) ? w.weight : 1))
      }
      if (w.cap !== undefined && Number.isFinite(w.cap)) clean.cap = w.cap
      return clean
    })
  return { ...profile, weights, edited: true, updatedAt: now }
}
