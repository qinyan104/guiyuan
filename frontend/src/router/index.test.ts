import { describe, expect, it, vi } from 'vitest'

vi.mock('../api/auth', () => ({
  getToken: () => 'token',
  isAdmin: () => true,
}))

vi.mock('../api/authSession', () => ({
  bootstrapAuthSession: vi.fn(async () => true),
}))

import router from './index'

describe('router legacy person-detail compatibility', () => {
  it('does not register the removed person-detail route', () => {
    expect(router.getRoutes().some(route => route.name === 'person-detail')).toBe(false)
  })

  it('does not register the removed print-preview route', () => {
    expect(router.getRoutes().some(route => route.name === 'print-preview')).toBe(false)
  })

  it('registers public legal and not-found routes', () => {
    const routeNames = router.getRoutes().map(route => route.name)

    expect(routeNames).toContain('privacy')
    expect(routeNames).toContain('terms')
    expect(routeNames).toContain('not-found')
  })

  it('registers the public register route', () => {
    const registerRoute = router.getRoutes().find(route => route.name === 'register')
    expect(registerRoute).toBeDefined()
    expect(registerRoute?.path).toBe('/register')
    expect(registerRoute?.meta.public).toBe(true)
  })

  it('nests all publication views including workbench under PublicationShellLayout and keeps lobby routes under AdminLayout', () => {
    for (const [path, expectedName] of [
      ['/publication/101', 'workbench'],
      ['/publication/101/gallery', 'publication-gallery'],
      ['/publication/101/stats', 'publication-stats'],
      ['/publication/101/timeline', 'publication-timeline'],
      ['/publication/101/activity', 'publication-activity'],
      ['/book-editor/publication/101', 'book-editor-publication'],
      ['/dashboard/admin/publications/101/reviews', 'admin-reviews'],
      ['/dashboard/admin/publications/101/accounts', 'admin-accounts'],
    ] as const) {
      const resolved = router.resolve(path)
      expect(resolved.name).toBe(expectedName)
      expect(resolved.matched.some(record => record.path === '/publication-workspace')).toBe(true)
      expect(resolved.matched.some(record => record.path === '/dashboard')).toBe(false)
    }

    const lobbyMatch = router.resolve('/dashboard/publications')
    expect(lobbyMatch.name).toBe('publications')
    expect(lobbyMatch.matched.some(record => record.path === '/dashboard')).toBe(true)
  })
})
