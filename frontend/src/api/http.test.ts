import { afterEach, describe, expect, it, vi } from 'vitest'
import http, {
  BusinessError,
  fetchBinaryResource,
  formatHttpError,
  isSameOriginUrl,
  shouldRetryAuthRefresh,
  unwrapApiResponse,
} from './http'

type ResponseRejected = (error: unknown) => Promise<unknown>
type RequestFulfilled = (config: { headers?: Record<string, unknown>; skipAuth?: boolean }) => Record<string, unknown>
type HttpWithInterceptorHandlers = {
  interceptors: {
    request: {
      handlers: Array<{ fulfilled: RequestFulfilled }>
    }
    response: {
      handlers: Array<{ rejected: ResponseRejected }>
    }
  }
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('isSameOriginUrl', () => {
  it('treats relative paths and same-origin absolute urls as same origin', () => {
    expect(isSameOriginUrl('/api/photos/1')).toBe(true)
    expect(isSameOriginUrl(`${window.location.origin}/api/photos/1`)).toBe(true)
  })

  it('treats other origins as cross-origin', () => {
    expect(isSameOriginUrl('https://cdn.example.com/a.png')).toBe(false)
    expect(isSameOriginUrl('http://localhost:9999/a.png')).toBe(false)
  })
})

describe('fetchBinaryResource', () => {
  it('uses the shared http client with credentials for same-origin resources', async () => {
    const getSpy = vi.spyOn(http, 'get').mockResolvedValue({ data: new Blob(['x']) } as never)

    await fetchBinaryResource('/api/photos/7')
    await fetchBinaryResource('/uploads/legacy/photo.png')

    expect(getSpy).toHaveBeenNthCalledWith(1, '/api/photos/7', {
      baseURL: '',
      responseType: 'blob',
    })
    // 其它同源受保护资源同样不能因为不是“照片路径”而丢掉凭证。
    expect(getSpy).toHaveBeenNthCalledWith(2, '/uploads/legacy/photo.png', {
      baseURL: '',
      responseType: 'blob',
    })
  })

  it('skips auth for cross-origin resources so the token is not leaked', async () => {
    const getSpy = vi.spyOn(http, 'get').mockResolvedValue({ data: new Blob(['x']) } as never)

    await fetchBinaryResource('https://cdn.example.com/a.png')

    expect(getSpy).toHaveBeenCalledWith('https://cdn.example.com/a.png', {
      baseURL: '',
      responseType: 'blob',
      skipAuth: true,
      adapter: 'fetch',
      withCredentials: false,
    })
  })

  it('routes blob/static URLs via native fetch and local /api URLs via desktop adapter in desktop mode', async () => {
    const tauriWindow = window as unknown as { __TAURI_INTERNALS__?: { invoke: () => Promise<unknown> } }
    const previous = tauriWindow.__TAURI_INTERNALS__
    tauriWindow.__TAURI_INTERNALS__ = { invoke: vi.fn() }
    const getSpy = vi.spyOn(http, 'get').mockResolvedValue({ data: new Blob(['x']) } as never)

    try {
      await fetchBinaryResource('/api/photos/7')
      await fetchBinaryResource('tauri://localhost/api/photos/7')
      await fetchBinaryResource('blob:http://tauri.localhost/abc-123')
      await fetchBinaryResource('/fonts/NotoSerifSC.ttf')

      expect(getSpy).toHaveBeenNthCalledWith(1, '/api/photos/7', {
        baseURL: '',
        responseType: 'blob',
      })
      expect(getSpy).toHaveBeenNthCalledWith(2, 'tauri://localhost/api/photos/7', {
        baseURL: '',
        responseType: 'blob',
      })
      expect(getSpy).toHaveBeenNthCalledWith(3, 'blob:http://tauri.localhost/abc-123', {
        baseURL: '',
        responseType: 'blob',
        skipAuth: true,
        adapter: 'fetch',
        withCredentials: false,
      })
      expect(getSpy).toHaveBeenNthCalledWith(4, '/fonts/NotoSerifSC.ttf', {
        baseURL: '',
        responseType: 'blob',
        skipAuth: true,
        adapter: 'fetch',
        withCredentials: false,
      })
    } finally {
      if (previous === undefined) delete tauriWindow.__TAURI_INTERNALS__
      else tauriWindow.__TAURI_INTERNALS__ = previous
    }
  })
})

describe('公开图片凭证边界', () => {
  // 分享代理真实路径形如 /api/shares/{token}/photos/{id}，必须与 ShareView 改写结果一致。
  it.each(['/api/shares/demo-token/photos/1', 'https://cdn.example/a.png'])('%s 不携带凭证', async url => {
    const { setAccessToken, clearSession } = await import('./tokenStore')
    setAccessToken('residual')
    const get = vi.spyOn(http, 'get').mockResolvedValue({ data: new Blob() })
    try {
      await fetchBinaryResource(url)
      expect(get).toHaveBeenCalledWith(
        url,
        expect.objectContaining({
          skipAuth: true,
          adapter: 'fetch',
          withCredentials: false,
        }),
      )
    } finally {
      get.mockRestore()
      clearSession()
    }
  })

  it('公开分享资源在残留 token 下也不注入 Authorization', async () => {
    const { setAccessToken, clearSession } = await import('./tokenStore')
    setAccessToken('residual-token')
    try {
      const requestInterceptor = (http as unknown as HttpWithInterceptorHandlers).interceptors.request.handlers[0]
        .fulfilled
      const shareRequest = requestInterceptor({
        headers: { Authorization: 'Bearer residual-token' },
        skipAuth: true,
      }) as { headers: Record<string, unknown> }
      expect(shareRequest.headers.Authorization).toBeUndefined()

      const privateRequest = requestInterceptor({ headers: {} }) as {
        headers: Record<string, unknown>
      }
      expect(privateRequest.headers.Authorization).toBe('Bearer residual-token')
    } finally {
      clearSession()
    }
  })
})

describe('request payloads', () => {
  it('keeps FormData multipart while still serializing JSON requests', async () => {
    const form = new FormData()
    form.append('file', new Blob(['gedcom']), 'family.ged')
    const multipartAdapter = vi.fn(async config => ({
      data: null,
      status: 200,
      statusText: 'OK',
      headers: {},
      config,
    }))
    const jsonAdapter = vi.fn(async config => ({
      data: null,
      status: 200,
      statusText: 'OK',
      headers: {},
      config,
    }))

    await http.post('/gedcom/import', form, { adapter: multipartAdapter })
    await http.post('/publications/1', { title: '家谱' }, { adapter: jsonAdapter })

    expect(multipartAdapter.mock.calls[0][0].data).toBe(form)
    expect(jsonAdapter.mock.calls[0][0].data).toBe(JSON.stringify({ title: '家谱' }))
    expect(jsonAdapter.mock.calls[0][0].headers['Content-Type']).toContain('application/json')
  })
})

describe('shouldRetryAuthRefresh', () => {
  it('skips auth endpoints to avoid refresh loops', () => {
    expect(shouldRetryAuthRefresh({ url: '/auth/refresh' })).toBe(false)
    expect(shouldRetryAuthRefresh({ url: '/auth/login' })).toBe(false)
    expect(shouldRetryAuthRefresh({ url: '/auth/register' })).toBe(false)
    expect(shouldRetryAuthRefresh({ url: '/auth/logout' })).toBe(false)
    expect(shouldRetryAuthRefresh({ url: '/auth/refresh?redirect=/home' })).toBe(false)
    expect(shouldRetryAuthRefresh({ url: '/publications' })).toBe(true)
  })

  it('still refreshes and retries /auth/me when the access token expires', () => {
    expect(shouldRetryAuthRefresh({ url: '/auth/me' })).toBe(true)
    expect(shouldRetryAuthRefresh({ url: '/auth/me?fresh=1' })).toBe(true)
  })
})

describe('isPrivatePersonPhotoUrl', () => {
  it('recognizes same-origin photo paths with query or hash suffixes', async () => {
    const { isPrivatePersonPhotoUrl } = await import('./http')
    expect(isPrivatePersonPhotoUrl('/api/photos/42')).toBe(true)
    expect(isPrivatePersonPhotoUrl('/api/photos/42?v=2')).toBe(true)
    expect(isPrivatePersonPhotoUrl(`${window.location.origin}/api/photos/42?v=2#top`)).toBe(true)
    expect(isPrivatePersonPhotoUrl('tauri://localhost/api/photos/42')).toBe(true)
    expect(isPrivatePersonPhotoUrl('https://cdn.example.com/api/photos/42')).toBe(false)
    expect(isPrivatePersonPhotoUrl('/api/shares/tok/photos/42')).toBe(false)
  })
})

describe('formatHttpError', () => {
  it('returns user-facing message from the error classifier', () => {
    expect(
      formatHttpError({
        config: { method: 'get', url: '/publications' },
        response: { status: 401, data: { message: 'Unauthorized' } },
      }),
    ).toBe('Unauthorized')
  })
})

describe('unwrapApiResponse', () => {
  it('returns payload when code is 200', async () => {
    const payload = { id: 1, username: 'alice' }
    await expect(unwrapApiResponse(Promise.resolve({ data: { code: 200, data: payload } }))).resolves.toEqual(payload)
  })

  it('throws BusinessError carrying the server message when code is not 200', async () => {
    const promise = Promise.resolve({ data: { code: 403, message: '权限不足', data: null } })

    await expect(unwrapApiResponse(promise)).rejects.toBeInstanceOf(BusinessError)
    await expect(unwrapApiResponse(promise)).rejects.toThrow('权限不足')
  })

  it('falls back to a generic message when the server omits one', async () => {
    const promise = Promise.resolve({ data: { code: 500, data: null } })

    await expect(unwrapApiResponse(promise)).rejects.toThrow('操作失败')
  })

  it('propagates network rejections untouched', async () => {
    const networkError = new Error('Network Error')

    await expect(unwrapApiResponse(Promise.reject(networkError))).rejects.toBe(networkError)
  })
})

describe('http interceptors', () => {
  it('dispatches concurrency-conflict event on 409 error', async () => {
    const { default: http } = await import('./http')
    const axiosMock = http as unknown as HttpWithInterceptorHandlers

    // We need to trigger the interceptor.
    // Since http is the actual axios instance, we might need to mock the response.
    // However, vitest might have already loaded it.

    const dispatchSpy = vi.spyOn(window, 'dispatchEvent')

    // Simulate a 409 error from axios
    const error = {
      response: {
        status: 409,
        data: { message: 'Conflict detected' },
      },
      config: { url: '/test' },
    }

    // Accessing private interceptors is tricky,
    // but we can try to find the one we added if we know its position.
    // Alternatively, we can just trigger the function we'll add.

    // Let's assume we add it to the response interceptors.
    const responseInterceptor = axiosMock.interceptors.response.handlers[0].rejected
    await responseInterceptor(error).catch(() => {
      // Expected rejection; this test only asserts emitted global events.
    })

    expect(dispatchSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        type: 'concurrency-conflict',
      }),
    )
  })

  it('does not dispatch concurrency-conflict for publication save conflicts', async () => {
    const { default: http } = await import('./http')
    const axiosMock = http as unknown as HttpWithInterceptorHandlers
    const dispatchSpy = vi.spyOn(window, 'dispatchEvent')

    const error = {
      response: {
        status: 409,
        data: { message: 'Publication is stale. Reload before saving.' },
      },
      config: { url: '/publications/7' },
    }

    const responseInterceptor = axiosMock.interceptors.response.handlers[0].rejected
    await responseInterceptor(error).catch(() => {
      // Expected rejection; this test only asserts emitted global events.
    })

    // api-error is always dispatched, but concurrency-conflict should not be
    const concurrencyEvents = dispatchSpy.mock.calls.filter(
      ([event]) => (event as CustomEvent).type === 'concurrency-conflict',
    )
    expect(concurrencyEvents).toHaveLength(0)
  })

  it('does not dispatch global events for public (skipAuth) requests', async () => {
    const { default: http } = await import('./http')
    const axiosMock = http as unknown as HttpWithInterceptorHandlers
    const dispatchSpy = vi.spyOn(window, 'dispatchEvent')

    const error = {
      response: {
        status: 409,
        data: { message: 'Conflict detected' },
      },
      config: { url: '/shares/tok', skipAuth: true },
    }

    const responseInterceptor = axiosMock.interceptors.response.handlers[0].rejected
    await responseInterceptor(error).catch(() => {
      // Expected rejection; public requests must stay side-effect free.
    })

    const concurrencyEvents = dispatchSpy.mock.calls.filter(
      ([event]) => (event as CustomEvent).type === 'concurrency-conflict',
    )
    expect(concurrencyEvents).toHaveLength(0)
  })

  it('injects Authorization for normal requests', async () => {
    const { default: http } = await import('./http')
    const { setAccessToken, clearAccessToken } = await import('./tokenStore')
    setAccessToken('token-abc')

    const axiosMock = http as unknown as HttpWithInterceptorHandlers
    const requestInterceptor = axiosMock.interceptors.request.handlers[0].fulfilled
    const result = requestInterceptor({ headers: {} }) as {
      headers: Record<string, unknown>
    }

    expect(result.headers.Authorization).toBe('Bearer token-abc')
    clearAccessToken()
  })

  it('does not inject Authorization for skipAuth requests', async () => {
    const { default: http } = await import('./http')
    const { setAccessToken, clearAccessToken } = await import('./tokenStore')
    setAccessToken('stale-token')

    const axiosMock = http as unknown as HttpWithInterceptorHandlers
    const requestInterceptor = axiosMock.interceptors.request.handlers[0].fulfilled
    const result = requestInterceptor({
      headers: { Authorization: 'Bearer stale-token' },
      skipAuth: true,
    }) as { headers: Record<string, unknown> }

    expect(result.headers.Authorization).toBeUndefined()
    clearAccessToken()
  })
})
