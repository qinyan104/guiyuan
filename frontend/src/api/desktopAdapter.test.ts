import { describe, expect, it } from 'vitest'
import { defaultSettings } from '../data/sampleFamily'
import type { ApiResponse } from '../types/api'
import {
  createDesktopAxiosAdapter,
  type DesktopRequestConfig,
  type DesktopResponse,
  MemoryDesktopBackend,
} from './desktopAdapter'

function req(method: string, url: string, data?: unknown, params?: Record<string, unknown>): DesktopRequestConfig {
  return {
    method,
    url,
    data,
    params,
    headers: {},
  }
}

function envelope<T>(resp: DesktopResponse): ApiResponse<T> {
  return resp.data as ApiResponse<T>
}

describe('desktopAdapter (offline SQLite/Memory HTTP bridge)', () => {
  it('auto-authenticates local user and bootstraps starter publication', async () => {
    const adapter = createDesktopAxiosAdapter(new MemoryDesktopBackend())

    const refresh = envelope<{ username: string }>(await adapter(req('POST', '/auth/refresh')))
    expect(refresh.code).toBe(200)
    expect(refresh.data.username).toBe('本地用户')

    const list = envelope<Array<{ id: number; title: string; accessRole: string }>>(
      await adapter(req('GET', '/publications')),
    )
    expect(list.data).toHaveLength(1)
    expect(list.data[0].title).toBe('张氏家谱')
    expect(list.data[0].accessRole).toBe('OWNER')
  })

  it('supports create, load, atomic person update, patch, search, and delete', async () => {
    const adapter = createDesktopAxiosAdapter(new MemoryDesktopBackend())

    const created = envelope<{ id: number }>(
      await adapter(
        req('POST', '/publications', {
          title: '李氏家谱',
          subtitle: '离线版',
          publication: {
            title: '李氏家谱',
            subtitle: '离线版',
            focusFamilyId: 'f1',
            people: { p1: { id: 'p1', name: '李明', gender: 'male' } },
            families: { f1: { id: 'f1', adults: ['p1'], children: [] } },
          },
          settings: defaultSettings,
        }),
      ),
    )
    const pubId = created.data.id
    expect(pubId).toBeGreaterThan(0)

    const atomic = envelope<{ newRevision: number }>(
      await adapter(
        req('PUT', `/publications/${pubId}/people/p1`, {
          name: '李明华',
          gender: 'male',
          birth: '1970',
          death: null,
          birthYear: 1970,
          deathYear: null,
          birthCalendar: null,
          deathCalendar: null,
          deceased: false,
          age: null,
          titleName: null,
          clan: null,
          note: '长子',
          highlightRole: null,
          avatarUrl: '',
          expectedPersonVersion: 1,
        }),
      ),
    )
    expect(atomic.data.newRevision).toBe(2)

    const search = envelope<{ people: Array<{ name: string }> }>(
      await adapter(req('GET', '/search', undefined, { q: '李明华' })),
    )
    expect(search.data.people).toHaveLength(1)
    expect(search.data.people[0].name).toBe('李明华')

    await adapter(req('DELETE', `/publications/${pubId}`))
    const listAfter = envelope<Array<{ id: number }>>(await adapter(req('GET', '/publications')))
    expect(listAfter.data.some(p => p.id === pubId)).toBe(false)
  })

  it('stores and serves gallery photos and tags locally', async () => {
    const adapter = createDesktopAxiosAdapter(new MemoryDesktopBackend())
    const list = envelope<Array<{ id: number }>>(await adapter(req('GET', '/publications')))
    const pubId = list.data[0].id

    const form = new FormData()
    form.append('file', new File([new Uint8Array([137, 80, 78, 71])], 'family.png', { type: 'image/png' }))
    form.append('title', '春节合影')
    const uploaded = envelope<{ id: number; title: string }>(
      await adapter(req('POST', `/publications/${pubId}/gallery`, form)),
    )
    const photoId = uploaded.data.id
    expect(uploaded.data.title).toBe('春节合影')

    const tag = envelope<{ personName: string }>(
      await adapter(
        req('POST', `/publications/${pubId}/gallery/${photoId}/tags`, {
          personId: 'p1',
          personName: '张大明',
          posX: 0.5,
          posY: 0.4,
        }),
      ),
    )
    expect(tag.data.personName).toBe('张大明')

    const imgResp = await adapter(req('GET', `/publications/${pubId}/gallery/${photoId}/image`))
    expect(imgResp.data).toBeInstanceOf(Blob)
    expect((imgResp.data as Blob).size).toBeGreaterThan(0)
  })

  it('exports and restores SQL backups offline', async () => {
    const adapter = createDesktopAxiosAdapter(new MemoryDesktopBackend())
    const backupResp = await adapter(req('GET', '/admin/backup'))
    expect(backupResp.data).toBeInstanceOf(Blob)
    const sqlText = await (backupResp.data as Blob).text()
    expect(sqlText).toContain('BEGIN TRANSACTION;')

    const form = new FormData()
    form.append('file', new File([sqlText], 'backup.sql', { type: 'application/sql' }))
    const restoreResp = envelope<{ filename: string }>(await adapter(req('POST', '/admin/restore', form)))
    expect(restoreResp.code).toBe(200)
    expect(restoreResp.data.filename).toBe('backup.sql')
  })
})
