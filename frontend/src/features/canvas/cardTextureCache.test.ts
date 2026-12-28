import { describe, expect, it, vi } from 'vitest'
import type { CardTexture } from './cardTextureCache'

vi.mock('../../api/http', () => ({ fetchBinaryResource: vi.fn() }))
import { CardTextureCache, disposeCardTexture, disposeTextureImage } from './cardTextureCache'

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

  it('evicts the oldest protected entries too when the protected set exceeds the cap', () => {
    const cache = new CardTextureCache(1)
    cache.set('p1', 'sig', texture('p1'), { evict: false })
    cache.set('p2', 'sig', texture('p2'), { evict: false })

    expect(cache.trim(new Set(['p1', 'p2']))).toEqual(['p1'])
    expect(cache.size).toBe(1)
    expect(cache.get('p1', 'sig')).toBeUndefined()
    expect(cache.get('p2', 'sig')).toBeDefined()
    expect(cache.trim(new Set(['p2']))).toEqual([])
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

  it('removes a cached texture only when the given instance matches', () => {
    const cache = new CardTextureCache()
    const first = texture('p1')
    const other = texture('p1')
    cache.set('p1', 'sig', first)

    expect(cache.remove('p1', other)).toBeUndefined()
    expect(cache.get('p1', 'sig')).toBe(first)
    expect(cache.remove('p1', first)).toBe(first)
    expect(cache.get('p1', 'sig')).toBeUndefined()
    expect(cache.remove('p1')).toBeUndefined()
    expect(cache.remove('missing')).toBeUndefined()
  })

  it('trims without a protected set and still enforces the cap for protected entries', () => {
    const cache = new CardTextureCache(1)
    cache.set('p1', 'sig', texture('p1'), { evict: false })
    cache.set('p2', 'sig', texture('p2'), { evict: false })

    expect(cache.trim()).toEqual(['p1'])
    expect(cache.size).toBe(1)
    expect(cache.get('p2', 'sig')).toBeDefined()

    cache.set('p3', 'sig', texture('p3'), { evict: false })
    expect(cache.trim(new Set(['p2', 'p3']))).toEqual(['p2'])
    expect(cache.size).toBe(1)
    expect(cache.get('p3', 'sig')).toBeDefined()
  })

  it('bounds the inline data url cache while resolving image hrefs', async () => {
    const { fetchBinaryResource } = await import('../../api/http')
    const mockFetch = vi.mocked(fetchBinaryResource)
    mockFetch.mockResolvedValue(new Blob(['x'], { type: 'image/png' }))
    const { DATA_URL_CACHE_MAX_ENTRIES, inlineImages } = await import('./cardTextureCache')
    const group = document.createElementNS('http://www.w3.org/2000/svg', 'g')
    for (let i = 0; i < DATA_URL_CACHE_MAX_ENTRIES + 20; i += 1) {
      const image = document.createElementNS('http://www.w3.org/2000/svg', 'image')
      image.setAttribute('href', `/api/photos/${i}`)
      group.appendChild(image)
    }
    const cache = new Map<string, Promise<string | null>>()
    await inlineImages(group, cache)
    expect(cache.size).toBeLessThanOrEqual(DATA_URL_CACHE_MAX_ENTRIES)
    expect(mockFetch).toHaveBeenCalledTimes(DATA_URL_CACHE_MAX_ENTRIES + 20)
    expect(group.querySelectorAll('image[href^="data:"]').length).toBeGreaterThan(0)
  })

  it('replaces an existing entry and refreshes its recency', () => {
    const cache = new CardTextureCache(2)
    const first = texture('p1')
    const replacement = texture('p1')
    cache.set('p1', 'sig', first)
    cache.set('p2', 'sig', texture('p2'))
    cache.set('p1', 'sig-2', replacement)

    expect(cache.get('p1', 'sig')).toBeUndefined()
    expect(cache.get('p1', 'sig-2')).toBe(replacement)
    cache.set('p3', 'sig', texture('p3'))
    expect(cache.get('p2', 'sig')).toBeUndefined()
    expect(cache.get('p1', 'sig-2')).toBe(replacement)
  })

  it('deduplicates hrefs, skips embedded data urls and clears hrefs when download fails', async () => {
    const { fetchBinaryResource } = await import('../../api/http')
    const mockFetch = vi.mocked(fetchBinaryResource)
    mockFetch.mockReset()
    mockFetch.mockResolvedValueOnce(new Blob(['x'], { type: 'image/png' })).mockRejectedValueOnce(new Error('fail'))
    const { inlineImages } = await import('./cardTextureCache')
    const group = document.createElementNS('http://www.w3.org/2000/svg', 'g')
    const createImage = (href: string | null) => {
      const image = document.createElementNS('http://www.w3.org/2000/svg', 'image')
      if (href !== null) image.setAttribute('href', href)
      group.appendChild(image)
      return image
    }
    const first = createImage('/api/photos/1')
    const duplicate = createImage('/api/photos/1')
    const embedded = createImage('data:image/png;base64,AAAA')
    const failed = createImage('/api/photos/2')
    const empty = createImage(null)

    await inlineImages(group, new Map())

    expect(mockFetch).toHaveBeenCalledTimes(2)
    expect(first.getAttribute('href')).toMatch(/^data:/)
    expect(duplicate.getAttribute('href')).toMatch(/^data:/)
    expect(embedded.getAttribute('href')).toBe('data:image/png;base64,AAAA')
    expect(failed.getAttribute('href')).toBeNull()
    expect(empty.getAttribute('href')).toBeNull()
  })

  it('caches failed downloads as an explicit null result', async () => {
    const { fetchBinaryResource } = await import('../../api/http')
    const mockFetch = vi.mocked(fetchBinaryResource)
    mockFetch.mockReset()
    mockFetch.mockRejectedValueOnce(new Error('fail'))
    const { inlineImages } = await import('./cardTextureCache')
    const group = document.createElementNS('http://www.w3.org/2000/svg', 'g')
    const image = document.createElementNS('http://www.w3.org/2000/svg', 'image')
    image.setAttribute('href', '/api/photos/broken')
    group.appendChild(image)
    const cache = new Map<string, Promise<string | null>>()

    await inlineImages(group, cache)

    await expect(cache.get('/api/photos/broken')).resolves.toBeNull()
    expect(image.getAttribute('href')).toBeNull()
  })

  it('closes ImageBitmap textures on dispose and ignores plain image elements', () => {
    const close = vi.fn()
    const bitmap = { close } as unknown as ImageBitmap
    disposeTextureImage(bitmap)
    expect(close).toHaveBeenCalledTimes(1)

    const plainImage = {} as HTMLImageElement
    expect(() => disposeTextureImage(plainImage)).not.toThrow()
    expect(() => disposeCardTexture(undefined)).not.toThrow()
    expect(() => disposeCardTexture({ ...texture('p1'), image: plainImage })).not.toThrow()
  })

  it('disposes the underlying ImageBitmap when a whole card texture is released', () => {
    const close = vi.fn()
    const bitmap = { close } as unknown as ImageBitmap
    disposeCardTexture({ ...texture('p1'), image: bitmap })
    expect(close).toHaveBeenCalledTimes(1)
  })

  it('evicts the first non-protected entry even when the oldest entry is protected', () => {
    const cache = new CardTextureCache(2)
    cache.set('p1', 'sig', texture('p1'), { evict: false })
    cache.set('p2', 'sig', texture('p2'), { evict: false })
    cache.set('p3', 'sig', texture('p3'), { evict: false })

    expect(cache.trim(new Set(['p1']))).toEqual(['p2'])
    expect(cache.size).toBe(2)
    expect(cache.get('p1', 'sig')).toBeDefined()
    expect(cache.get('p2', 'sig')).toBeUndefined()
    expect(cache.get('p3', 'sig')).toBeDefined()
  })

  it('refreshes recency when an existing entry is replaced without being read first', () => {
    const cache = new CardTextureCache(2)
    cache.set('p1', 'sig', texture('p1'))
    cache.set('p2', 'sig', texture('p2'))
    const replacement = texture('p1')
    cache.set('p1', 'sig-2', replacement)
    cache.set('p3', 'sig', texture('p3'))

    expect(cache.get('p2', 'sig')).toBeUndefined()
    expect(cache.get('p1', 'sig-2')).toBe(replacement)
  })

  it('falls back to xlink:href when the plain href attribute is absent', async () => {
    const { fetchBinaryResource } = await import('../../api/http')
    const mockFetch = vi.mocked(fetchBinaryResource)
    mockFetch.mockReset()
    mockFetch.mockResolvedValue(new Blob(['x'], { type: 'image/png' }))
    const { inlineImages } = await import('./cardTextureCache')
    const group = document.createElementNS('http://www.w3.org/2000/svg', 'g')
    const image = document.createElementNS('http://www.w3.org/2000/svg', 'image')
    image.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', '/api/photos/xlink')
    group.appendChild(image)

    await inlineImages(group, new Map())

    expect(mockFetch).toHaveBeenCalledWith('/api/photos/xlink')
    expect(image.getAttribute('href')).toMatch(/^data:/)
  })

  it('prefers data-original-photo-url over transient blob or empty hrefs when inlining', async () => {
    const { fetchBinaryResource } = await import('../../api/http')
    const mockFetch = vi.mocked(fetchBinaryResource)
    mockFetch.mockReset()
    mockFetch.mockResolvedValue(new Blob(['img'], { type: 'image/png' }))
    const { inlineImages } = await import('./cardTextureCache')
    const group = document.createElementNS('http://www.w3.org/2000/svg', 'g')

    const withBlob = document.createElementNS('http://www.w3.org/2000/svg', 'image')
    withBlob.setAttribute('href', 'blob:http://tauri.localhost/transient-lease')
    withBlob.setAttribute('data-original-photo-url', '/api/photos/99')
    group.appendChild(withBlob)

    const notYetLoaded = document.createElementNS('http://www.w3.org/2000/svg', 'image')
    notYetLoaded.setAttribute('data-original-photo-url', '/api/photos/100')
    group.appendChild(notYetLoaded)

    await inlineImages(group, new Map())

    expect(mockFetch).toHaveBeenCalledWith('/api/photos/99')
    expect(mockFetch).toHaveBeenCalledWith('/api/photos/100')
    expect(withBlob.getAttribute('href')).toMatch(/^data:/)
    expect(notYetLoaded.getAttribute('href')).toMatch(/^data:/)
  })

  it('records a failed read as a cached null miss and clears the image href', async () => {
    const { fetchBinaryResource } = await import('../../api/http')
    const mockFetch = vi.mocked(fetchBinaryResource)
    mockFetch.mockReset()
    mockFetch.mockResolvedValue(new Blob(['x'], { type: 'image/png' }))
    const { inlineImages } = await import('./cardTextureCache')
    const group = document.createElementNS('http://www.w3.org/2000/svg', 'g')
    const image = document.createElementNS('http://www.w3.org/2000/svg', 'image')
    image.setAttribute('href', '/api/photos/read-fail')
    group.appendChild(image)
    const cache = new Map<string, Promise<string | null>>()
    const readSpy = vi.spyOn(FileReader.prototype, 'readAsDataURL').mockImplementation(function (this: FileReader) {
      this.onerror?.({} as ProgressEvent<FileReader>)
    })

    try {
      await inlineImages(group, cache)
    } finally {
      readSpy.mockRestore()
    }

    expect(image.getAttribute('href')).toBeNull()
    await expect(cache.get('/api/photos/read-fail')).resolves.toBeNull()
  })

  it('keeps the data url cache at its cap instead of evicting down to nothing', async () => {
    const { fetchBinaryResource } = await import('../../api/http')
    const mockFetch = vi.mocked(fetchBinaryResource)
    mockFetch.mockReset()
    mockFetch.mockResolvedValue(new Blob(['x'], { type: 'image/png' }))
    const { DATA_URL_CACHE_MAX_ENTRIES, inlineImages } = await import('./cardTextureCache')
    const group = document.createElementNS('http://www.w3.org/2000/svg', 'g')
    for (let i = 0; i < DATA_URL_CACHE_MAX_ENTRIES + 20; i += 1) {
      const image = document.createElementNS('http://www.w3.org/2000/svg', 'image')
      image.setAttribute('href', `/api/photos/cap-${i}`)
      group.appendChild(image)
    }
    const cache = new Map<string, Promise<string | null>>()

    await inlineImages(group, cache)

    expect(cache.size).toBe(DATA_URL_CACHE_MAX_ENTRIES)
  })

  it('stops trimming when a capped cache reports no oldest key', async () => {
    const { fetchBinaryResource } = await import('../../api/http')
    const mockFetch = vi.mocked(fetchBinaryResource)
    mockFetch.mockReset()
    mockFetch.mockResolvedValue(new Blob(['x'], { type: 'image/png' }))
    const { DATA_URL_CACHE_MAX_ENTRIES, inlineImages } = await import('./cardTextureCache')
    const group = document.createElementNS('http://www.w3.org/2000/svg', 'g')
    const image = document.createElementNS('http://www.w3.org/2000/svg', 'image')
    image.setAttribute('href', '/api/photos/no-oldest')
    group.appendChild(image)
    const cache = {
      size: DATA_URL_CACHE_MAX_ENTRIES,
      get: () => undefined,
      set: vi.fn(),
      keys: () => ({ next: () => ({ value: undefined, done: true }) }),
      delete: vi.fn(() => {
        cache.size -= 1
        return true
      }),
    }

    await inlineImages(group, cache as unknown as Map<string, Promise<string | null>>)

    expect(cache.delete).not.toHaveBeenCalled()
    expect(cache.set).toHaveBeenCalledWith('/api/photos/no-oldest', expect.any(Promise))
  })

  it('stops cache loops defensively when the entry map reports no keys while over capacity', () => {
    const noKeys = () => ({
      next: () => ({ value: undefined as string | undefined, done: true }),
      [Symbol.iterator]() {
        return this
      },
    })

    const trimCache = new CardTextureCache(1)
    let trimSize = 2
    const trimEntries = {
      get size() {
        return trimSize
      },
      keys: noKeys,
      delete: vi.fn(() => {
        trimSize -= 1
        return true
      }),
    }
    Object.defineProperty(trimCache, 'entries', { value: trimEntries })
    expect(trimCache.trim(new Set(['p1']))).toEqual([])
    expect(trimEntries.delete).not.toHaveBeenCalled()

    const evictCache = new CardTextureCache(1)
    let evictSize = 3
    const evictEntries = {
      get size() {
        return evictSize
      },
      keys: noKeys,
      delete: vi.fn(() => {
        evictSize -= 1
        return true
      }),
      set: vi.fn(),
    }
    Object.defineProperty(evictCache, 'entries', { value: evictEntries })
    evictCache.set('p1', 'sig', texture('p1'))
    expect(evictEntries.delete).toHaveBeenCalledTimes(1)
    expect(evictSize).toBe(2)
  })
})
