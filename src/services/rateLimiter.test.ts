import { describe, expect, it } from 'vitest'
import { parseRules, RateLimiter } from './rateLimiter'

/** Relógio falso: `sleep` só avança o tempo, sem esperar de verdade. */
function fakeClock() {
  const clock = { t: 0, waits: [] as number[] }
  return {
    clock,
    deps: {
      now: () => clock.t,
      sleep: async (ms: number) => {
        clock.t += ms
      },
      onWait: (_p: string, ms: number) => clock.waits.push(ms)
    }
  }
}

function headers(map: Record<string, string>): { get(name: string): string | null } {
  const lower = Object.fromEntries(Object.entries(map).map(([k, v]) => [k.toLowerCase(), v]))
  return { get: (n) => lower[n.toLowerCase()] ?? null }
}

const SEARCH_HEADERS = {
  'X-Rate-Limit-Rules': 'Ip',
  'X-Rate-Limit-Ip': '5:10:60,15:60:300',
  'X-Rate-Limit-Ip-State': '1:10:0,1:60:0'
}

describe('parseRules', () => {
  it('lê os trios max:periodo:penalidade', () => {
    expect(parseRules('5:10:60,15:60:300')).toEqual([
      { maxHits: 5, periodSec: 10, penaltySec: 60 },
      { maxHits: 15, periodSec: 60, penaltySec: 300 }
    ])
  })
})

describe('RateLimiter', () => {
  it('não espera enquanto há folga', async () => {
    const { clock, deps } = fakeClock()
    const rl = new RateLimiter(deps)
    rl.update('search', headers(SEARCH_HEADERS), 200)
    for (let i = 0; i < 3; i++) await rl.acquire('search')
    expect(clock.waits).toEqual([])
  })

  it('espera quando chegaria ao limite (com 1 de folga)', async () => {
    const { clock, deps } = fakeClock()
    const rl = new RateLimiter(deps)
    rl.update('search', headers({ ...SEARCH_HEADERS, 'X-Rate-Limit-Ip-State': '0:10:0,0:60:0' }), 200)
    // limite 5 em 10s -> usamos no máximo 4 em 10s
    for (let i = 0; i < 4; i++) await rl.acquire('search')
    expect(clock.waits).toEqual([])
    await rl.acquire('search')
    expect(clock.waits).toHaveLength(1)
    expect(clock.t).toBeGreaterThanOrEqual(10_000)
  })

  it('respeita o bloqueio informado pelo servidor', async () => {
    const { clock, deps } = fakeClock()
    const rl = new RateLimiter(deps)
    rl.update('search', headers({ ...SEARCH_HEADERS, 'X-Rate-Limit-Ip-State': '6:10:45,6:60:0' }), 200)
    await rl.acquire('search')
    expect(clock.t).toBeGreaterThanOrEqual(45_000)
  })

  it('respeita Retry-After de uma resposta 429', async () => {
    const { clock, deps } = fakeClock()
    const rl = new RateLimiter(deps)
    rl.update('fetch', headers({ 'Retry-After': '30' }), 429)
    await rl.acquire('fetch')
    expect(clock.t).toBeGreaterThanOrEqual(30_000)
  })

  it('políticas são independentes', async () => {
    const { clock, deps } = fakeClock()
    const rl = new RateLimiter(deps)
    rl.update('search', headers({ 'Retry-After': '30' }), 429)
    await rl.acquire('fetch')
    expect(clock.t).toBe(0)
  })
})

describe('RateLimiter: reinício, aviso e cota', () => {
  const FULL = {
    'X-Rate-Limit-Rules': 'Ip',
    'X-Rate-Limit-Ip': '5:10:60,30:300:1800',
    'X-Rate-Limit-Ip-State': '0:10:0,0:300:0'
  }

  it('o histórico sobrevive a um reinício (não supõe que tudo foi agora)', async () => {
    const { clock, deps } = fakeClock()
    const a = new RateLimiter(deps)
    a.update('search', headers(FULL), 200)
    for (let i = 0; i < 4; i++) {
      await a.acquire('search')
      clock.t += 11_000
    }
    const saved = a.snapshot()
    clock.t += 200_000 // passou um tempo; app reiniciou
    const b = new RateLimiter(deps)
    b.restore(saved)
    // o servidor diz que há 4 no período de 300 s: não deve virar "4 agora"
    b.update('search', headers({ ...FULL, 'X-Rate-Limit-Ip-State': '0:10:0,4:300:0' }), 200)
    expect(b.waitTime('search')).toBe(0)
    expect(b.quota('search')).toMatchObject({ used: 4, max: 29, periodSec: 300 })
  })

  it('com maxWaitMs não trava: avisa quanto falta e não gasta a vez', async () => {
    const { clock, deps } = fakeClock()
    const rl = new RateLimiter(deps)
    rl.update('search', headers({ ...FULL, 'X-Rate-Limit-Ip-State': '0:10:0,29:300:0' }), 200)
    await expect(rl.acquire('search', { maxWaitMs: 8000 })).rejects.toMatchObject({
      name: 'RateLimitedError'
    })
    const err = (await rl.acquire('search', { maxWaitMs: 8000 }).catch((e: unknown) => e)) as {
      waitMs: number
    }
    expect(err.waitMs).toBeGreaterThan(8000)
    expect(clock.t).toBe(0)
    expect(clock.waits).toEqual([])
  })

  it('espera curta continua esperando normalmente', async () => {
    const { clock, deps } = fakeClock()
    const rl = new RateLimiter(deps)
    rl.update('search', headers(FULL), 200)
    for (let i = 0; i < 4; i++) await rl.acquire('search', { maxWaitMs: 15_000 })
    await rl.acquire('search', { maxWaitMs: 15_000 }) // 5º em 10 s: espera ~10 s, dentro do limite
    expect(clock.t).toBeGreaterThanOrEqual(10_000)
  })
})

describe('RateLimiter: contagem do servidor', () => {
  const RULES = {
    'X-Rate-Limit-Rules': 'Ip',
    'X-Rate-Limit-Ip': '5:10:60,15:60:300,30:300:1800'
  }

  it('buscas antigas da janela de 5 min não travam as janelas de 10 s e 1 min', async () => {
    const { clock, deps } = fakeClock()
    const rl = new RateLimiter(deps)
    // o servidor diz: 1 nos últimos 10 s, 1 no último minuto, 20 nos últimos 5 min
    rl.update('search', headers({ ...RULES, 'X-Rate-Limit-Ip-State': '1:10:0,1:60:0,20:300:0' }), 200)
    expect(rl.waitTime('search')).toBe(0)
    await rl.acquire('search')
    await rl.acquire('search')
    expect(clock.waits).toEqual([])
  })

  it('ainda espera quando a janela de 5 min está mesmo cheia', () => {
    const { deps } = fakeClock()
    const rl = new RateLimiter(deps)
    rl.update('search', headers({ ...RULES, 'X-Rate-Limit-Ip-State': '1:10:0,1:60:0,29:300:0' }), 200)
    expect(rl.waitTime('search')).toBeGreaterThan(0)
  })
})
