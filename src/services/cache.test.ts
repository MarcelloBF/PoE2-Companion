import { describe, expect, it, vi } from 'vitest'
import { Cache } from './cache'
import { openDatabase } from './db'

function setup(): { cache: Cache; clock: { t: number } } {
  const clock = { t: 1_000_000 }
  const cache = new Cache(openDatabase(':memory:'), () => clock.t)
  return { cache, clock }
}

const MIN = 60_000

describe('Cache.getOrFetch', () => {
  it('busca uma vez e reaproveita dentro do TTL', async () => {
    const { cache, clock } = setup()
    const fetcher = vi.fn().mockResolvedValue({ kind: 'fresh', value: { a: 1 }, etag: 'v1' })

    await cache.getOrFetch('k', 15 * MIN, fetcher)
    clock.t += 10 * MIN
    const second = await cache.getOrFetch('k', 15 * MIN, fetcher)

    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(second).toMatchObject({ value: { a: 1 }, fromCache: true, stale: false })
  })

  it('depois do TTL, manda o ETag e aceita 304 sem trocar o valor', async () => {
    const { cache, clock } = setup()
    await cache.getOrFetch('k', 15 * MIN, async () => ({ kind: 'fresh', value: 'old', etag: 'v1' }))
    clock.t += 16 * MIN

    const fetcher = vi.fn().mockResolvedValue({ kind: 'not-modified' })
    const result = await cache.getOrFetch('k', 15 * MIN, fetcher)

    expect(fetcher).toHaveBeenCalledWith('v1')
    expect(result.value).toBe('old')
    // e a validade foi renovada:
    clock.t += 5 * MIN
    await cache.getOrFetch('k', 15 * MIN, fetcher)
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('se a rede falhar, devolve o valor antigo marcado como stale', async () => {
    const { cache, clock } = setup()
    await cache.getOrFetch('k', MIN, async () => ({ kind: 'fresh', value: 42 }))
    clock.t += 2 * MIN

    const result = await cache.getOrFetch('k', MIN, async () => {
      throw new Error('offline')
    })
    expect(result).toMatchObject({ value: 42, stale: true })
  })

  it('sem cache e sem rede, propaga o erro', async () => {
    const { cache } = setup()
    await expect(
      cache.getOrFetch('k', MIN, async () => {
        throw new Error('offline')
      })
    ).rejects.toThrow('offline')
  })
})
