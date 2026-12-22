/**
 * Respeita os limites de requisição da API de trade da GGG (regra 2).
 *
 * A GGG informa os limites em cada resposta, por exemplo:
 *   X-Rate-Limit-Rules: Ip
 *   X-Rate-Limit-Ip:       5:10:60,15:60:300,30:300:1800
 *   X-Rate-Limit-Ip-State: 1:10:0,1:60:0,1:300:0
 *
 * Cada trio "max:periodo:penalidade" significa: no máximo `max` requisições a
 * cada `periodo` segundos; quem passar fica bloqueado `penalidade` segundos.
 * No "-State", o trio é "usadas:periodo:segundos_restantes_de_bloqueio".
 *
 * Os limites são separados por "política" (busca e fetch têm limites
 * diferentes), então guardamos um estado por política.
 *
 * Como funciona:
 *  1. Antes de cada requisição, `acquire()` olha o histórico local de
 *     requisições e espera o necessário para não estourar nenhuma regra
 *     (deixando 1 de folga).
 *  2. Depois da resposta, `update()` lê os headers: aprende as regras e, se o
 *     servidor disser que já estamos bloqueados (ou mandar 429/Retry-After),
 *     marca até quando esperar.
 */

export interface RateRule {
  maxHits: number
  periodSec: number
  penaltySec: number
}

export interface RateLimiterDeps {
  now?: () => number
  sleep?: (ms: number) => Promise<void>
  /** Avisado quando for preciso esperar (a interface mostra "aguardando X s"). */
  onWait?: (policy: string, waitMs: number) => void
  /** Chamado quando o estado muda (para salvar em disco). */
  onChange?: () => void
}

/** A espera necessária passa do máximo aceito: quem chamou decide o que fazer (ex.: avisar). */
export class RateLimitedError extends Error {
  override readonly name = 'RateLimitedError'
  constructor(
    readonly policy: string,
    readonly waitMs: number
  ) {
    super(`Limite de buscas do trade: libera em ${Math.ceil(waitMs / 1000)} s.`)
  }
}

export interface RateQuota {
  /** Requisições usadas na regra mais apertada agora. */
  used: number
  /** Máximo que o app se permite (limite da GGG menos 1 de folga). */
  max: number
  periodSec: number
  /** Segundos até liberar a próxima vaga dessa regra (0 se há folga). */
  freeInSec: number
}

export type RateSnapshot = Record<string, PolicyState>

interface PolicyState {
  rules: RateRule[]
  /** Momentos (ms) das requisições feitas por este app. */
  history: number[]
  /**
   * Requisições que o servidor contou e nós não (ex.: o site aberto no navegador, ou antes
   * de um reinício), guardadas POR REGRA (chave = período em s). Antes elas iam para o
   * histórico geral e as 20 buscas da janela de 5 min "lotavam" também as janelas de 10 s
   * e 1 min, fazendo o app esperar à toa.
   */
  extra: Record<number, number[]>
  blockedUntil: number
}

/** Regras conservadoras usadas antes da primeira resposta ensinar as reais. */
const DEFAULT_RULES: RateRule[] = [{ maxHits: 3, periodSec: 10, penaltySec: 60 }]

export function parseRules(header: string | null | undefined): RateRule[] {
  if (!header) return []
  return header.split(',').flatMap((part) => {
    const [a, b, c] = part.split(':').map(Number)
    if (a === undefined || b === undefined || c === undefined || [a, b, c].some(Number.isNaN)) return []
    return [{ maxHits: a, periodSec: b, penaltySec: c }]
  })
}

export class RateLimiter {
  private readonly policies = new Map<string, PolicyState>()
  private readonly now: () => number
  private readonly sleep: (ms: number) => Promise<void>
  private readonly onWait?: (policy: string, waitMs: number) => void
  private readonly onChange?: () => void

  constructor(deps: RateLimiterDeps = {}) {
    this.now = deps.now ?? Date.now
    this.sleep = deps.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)))
    this.onWait = deps.onWait
    this.onChange = deps.onChange
  }

  private state(policy: string): PolicyState {
    let s = this.policies.get(policy)
    if (!s) {
      s = { rules: DEFAULT_RULES, history: [], extra: {}, blockedUntil: 0 }
      this.policies.set(policy, s)
    }
    return s
  }

  /** Requisições dentro da janela de uma regra: as nossas + as que só o servidor viu. */
  private hits(s: PolicyState, periodSec: number, now: number): number[] {
    const from = now - periodSec * 1000
    return [...s.history, ...(s.extra[periodSec] ?? [])].filter((t) => t > from).sort((a, b) => a - b)
  }

  /** Quanto tempo (ms) seria preciso esperar agora antes de uma requisição. */
  waitTime(policy: string): number {
    const s = this.state(policy)
    const now = this.now()
    let wait = Math.max(0, s.blockedUntil - now)

    for (const rule of s.rules) {
      const windowMs = rule.periodSec * 1000
      const recent = this.hits(s, rule.periodSec, now)
      // Folga de 1 requisição: o relógio da GGG e o nosso não são idênticos.
      const allowed = Math.max(1, rule.maxHits - 1)
      if (recent.length >= allowed) {
        // Espera até a requisição mais antiga "sair" da janela.
        const oldestThatMustExpire = recent[recent.length - allowed]!
        wait = Math.max(wait, oldestThatMustExpire + windowMs - now + 50)
      }
    }
    return wait
  }

  /**
   * Espera (se preciso) e registra a requisição. Com `maxWaitMs`, se a espera for maior
   * lança RateLimitedError na hora (sem esperar e sem gastar a vez).
   */
  async acquire(policy: string, opts: { maxWaitMs?: number } = {}): Promise<void> {
    for (;;) {
      const wait = this.waitTime(policy)
      if (wait <= 0) break
      if (opts.maxWaitMs !== undefined && wait > opts.maxWaitMs) throw new RateLimitedError(policy, wait)
      this.onWait?.(policy, wait)
      await this.sleep(wait)
    }
    const s = this.state(policy)
    s.history.push(this.now())
    // Guarda só o histórico que ainda importa (maior período das regras).
    const longest = Math.max(...s.rules.map((r) => r.periodSec), 10) * 1000
    s.history = s.history.filter((t) => t > this.now() - longest)
    for (const p of Object.keys(s.extra).map(Number))
      s.extra[p] = s.extra[p]!.filter((t) => t > this.now() - p * 1000)
    this.onChange?.()
  }

  /** A regra mais perto do limite agora (para mostrar "12/29 buscas em 5 min"). */
  quota(policy: string): RateQuota | undefined {
    const s = this.policies.get(policy)
    if (!s) return undefined
    const now = this.now()
    let best: RateQuota | undefined
    for (const rule of s.rules) {
      const windowMs = rule.periodSec * 1000
      const recent = this.hits(s, rule.periodSec, now)
      const max = Math.max(1, rule.maxHits - 1)
      const freeInSec =
        recent.length >= max ? Math.ceil((recent[recent.length - max]! + windowMs - now) / 1000) : 0
      const q = { used: recent.length, max, periodSec: rule.periodSec, freeInSec }
      if (
        !best ||
        q.used / q.max > best.used / best.max ||
        (q.used / q.max === best.used / best.max && q.periodSec > best.periodSec)
      )
        best = q
    }
    return best
  }

  /** Estado para salvar em disco: assim um reinício do app não "esquece" as buscas feitas. */
  snapshot(): RateSnapshot {
    return Object.fromEntries(
      [...this.policies].map(([k, v]) => [
        k,
        {
          rules: v.rules,
          history: [...v.history],
          extra: structuredClone(v.extra),
          blockedUntil: v.blockedUntil
        }
      ])
    )
  }

  restore(data: unknown): void {
    if (typeof data !== 'object' || data === null) return
    const now = this.now()
    for (const [policy, raw] of Object.entries(data as Record<string, Partial<PolicyState>>)) {
      const rules = Array.isArray(raw.rules)
        ? raw.rules.filter((r) => r && r.maxHits > 0 && r.periodSec > 0)
        : []
      const longest = Math.max(10, ...rules.map((r) => r.periodSec)) * 1000
      const history = Array.isArray(raw.history)
        ? raw.history.filter((t) => typeof t === 'number' && t > now - longest && t <= now)
        : []
      const blockedUntil = typeof raw.blockedUntil === 'number' ? raw.blockedUntil : 0
      const extra: Record<number, number[]> = {}
      if (raw.extra && typeof raw.extra === 'object')
        for (const [p, list] of Object.entries(raw.extra))
          if (Array.isArray(list))
            extra[Number(p)] = list.filter(
              (t) => typeof t === 'number' && t > now - Number(p) * 1000 && t <= now
            )
      this.policies.set(policy, { rules: rules.length ? rules : DEFAULT_RULES, history, extra, blockedUntil })
    }
  }

  /** Atualiza o estado com os headers da resposta. */
  update(policy: string, headers: { get(name: string): string | null }, status: number): void {
    const s = this.state(policy)
    const ruleNames = (headers.get('x-rate-limit-rules') ?? '')
      .split(',')
      .map((r) => r.trim())
      .filter(Boolean)

    const learned: RateRule[] = []
    for (const name of ruleNames) {
      const rules = parseRules(headers.get(`x-rate-limit-${name}`))
      const states = parseRules(headers.get(`x-rate-limit-${name}-state`))
      learned.push(...rules)
      // states usa o mesmo formato: hits:periodo:bloqueio_restante
      for (const st of states) {
        if (st.penaltySec > 0) {
          s.blockedUntil = Math.max(s.blockedUntil, this.now() + st.penaltySec * 1000)
        }
        // Se o servidor contou mais requisições do que nós (ex.: o site aberto
        // no navegador usa o mesmo IP), completamos o histórico local.
        const local = this.hits(s, st.periodSec, this.now()).length
        if (local < st.maxHits) {
          const list = (s.extra[st.periodSec] ??= [])
          for (let i = local; i < st.maxHits; i++) list.push(this.now())
        }
      }
    }
    if (learned.length > 0) s.rules = learned

    if (status === 429) {
      const retryAfter = Number(headers.get('retry-after'))
      const penalty = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : 60
      s.blockedUntil = Math.max(s.blockedUntil, this.now() + penalty * 1000)
    }
    this.onChange?.()
  }
}
