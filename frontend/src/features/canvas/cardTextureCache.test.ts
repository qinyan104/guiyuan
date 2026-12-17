import { describe, expect, it } from 'vitest'
import type { CardTexture } from './cardTextureCache'
import { CardTextureCache } from './cardTextureCache'

function texture(personId: string): CardTexture {
  return {
    personId,
    image: {} as HTMLImageElement,
    x: 0,
    y: 0,
    width: 10,
    height: 10,
  }
}

describe('CardTextureCache', () => {
  it('returns cached textures only while the signature still matches', () => {
    const cache = new CardTextureCache()
    const cached = texture('p1')

    cache.set('p1', 'sig-1', cached)

    expect(cache.get('p1', 'sig-1')).toBe(cached)
    expect(cache.get('p1', 'sig-2')).toBeUndefined()
    expect(cache.size).toBe(1)
  })

  it('evicts the least recently used texture and refreshes entries on read', () => {
    const cache = new CardTextureCache(2)
    cache.set('p1', 'sig', texture('p1'))
    cache.set('p2', 'sig', texture('p2'))
    expect(cache.get('p1', 'sig')?.personId).toBe('p1')

    cache.set('p3', 'sig', texture('p3'))

    expect(cache.get('p1', 'sig')).toBeDefined()
    expect(cache.get('p2', 'sig')).toBeUndefined()
    expect(cache.get('p3', 'sig')).toBeDefined()
    expect(cache.size).toBe(2)
  })

  it('supports temporary overflow and trims non-protected entries first', () => {
    const cache = new CardTextureCache(2)
    cache.set('p1', 'sig', texture('p1'), { evict: false })
    cache.set('p2', 'sig', texture('p2'), { evict: false })
    cache.set('p3', 'sig', texture('p3'), { evict: false })
    expect(cache.size).toBe(3)

    expect(cache.trim(new Set(['p2']))).toEqual(['p1'])

    expect(cache.size).toBe(2)
    expect(cache.get('p1', 'sig')).toBeUndefined()
    expect(cache.get('p2', 'sig')).toBeDefined()
    expect(cache.get('p3', 'sig')).toBeDefined()
  })

  it('returns evicted entries and keeps all protected entries temporarily above the cap', () => {
    const cache = new CardTextureCache(1)
    cache.set('p1', 'sig', texture('p1'), { evict: false })
    cache.set('p2', 'sig', texture('p2'), { evict: false })

    expect(cache.trim(new Set(['p1', 'p2']))).toEqual([])
    expect(cache.size).toBe(2)
    expect(cache.trim(new Set(['p2']))).toEqual(['p1'])
    expect(cache.get('p1', 'sig')).toBeUndefined()
    expect(cache.get('p2', 'sig')).toBeDefined()
  })

  it('retains only textures for the active card set and can be cleared', () => {
    const cache = new CardTextureCache()
    cache.set('p1', 'sig', texture('p1'))
    cache.set('p2', 'sig', texture('p2'))
    cache.set('p3', 'sig', texture('p3'))

    cache.retain(new Set(['p2', 'p3']))
    expect(cache.get('p1', 'sig')).toBeUndefined()
    expect(cache.get('p2', 'sig')).toBeDefined()

    cache.clear()
    expect(cache.size).toBe(0)
  })
})
