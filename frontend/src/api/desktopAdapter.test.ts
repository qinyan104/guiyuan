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

  it('uploads and fetches person photos including parameterized data URLs', async () => {
    const backend = new MemoryDesktopBackend()
    const adapter = createDesktopAxiosAdapter(backend)

    const form = new FormData()
    form.append('file', new File([new Uint8Array([137, 80, 78, 71, 13, 10])], 'avatar.png', { type: 'image/png' }))
    form.append('personId', 'p1')
    form.append('publicationId', '1')

    const uploaded = envelope<{ id: number }>(await adapter(req('POST', '/photos', form)))
    expect(uploaded.code).toBe(200)
    expect(uploaded.data.id).toBeGreaterThan(0)

    const fetched = await adapter(req('GET', `/api/photos/${uploaded.data.id}`))
    expect(fetched.data).toBeInstanceOf(Blob)
    expect((fetched.data as Blob).size).toBe(6)

    // Verify data URLs with extra MIME parameters (e.g. charset=utf-8) decode cleanly
    const svgId = await backend.uploadPersonPhoto({
      publicationId: 1,
      personId: 'p2',
      mimeType: 'image/svg+xml',
      dataUrl: 'data:image/svg+xml;charset=utf-8;base64,PHN2Zz48L3N2Zz4=',
    })
    const svgResp = await adapter(req('GET', `/photos/${svgId.id}`))
    expect(svgResp.data).toBeInstanceOf(Blob)
    expect(await (svgResp.data as Blob).text()).toBe('<svg></svg>')

    // Verify full Tauri origins (tauri://localhost and http://tauri.localhost) resolve cleanly
    const tauriSchemeResp = await adapter(req('GET', `tauri://localhost/api/photos/${uploaded.data.id}`))
    expect(tauriSchemeResp.data).toBeInstanceOf(Blob)
    expect((tauriSchemeResp.data as Blob).size).toBe(6)

    const tauriHttpResp = await adapter(req('GET', `http://tauri.localhost/api/photos/${uploaded.data.id}`))
    expect(tauriHttpResp.data).toBeInstanceOf(Blob)
    expect((tauriHttpResp.data as Blob).size).toBe(6)

    // Verify empty/malformed dataUrl throws instead of returning an empty 0-byte blob
    const brokenId = await backend.uploadPersonPhoto({
      publicationId: 1,
      personId: 'p3',
      mimeType: 'image/png',
      dataUrl: '',
    })
    await expect(adapter(req('GET', `/api/photos/${brokenId.id}`))).rejects.toThrow('照片数据无效或文件已丢失')
  })

  it('runs real local genealogy validation and person-scoped validation', async () => {
    const adapter = createDesktopAxiosAdapter(new MemoryDesktopBackend())

    const created = envelope<{ id: number }>(
      await adapter(
        req('POST', '/publications', {
          title: '陈氏测试谱',
          subtitle: '校验样本',
          publication: {
            title: '陈氏测试谱',
            subtitle: '校验样本',
            focusFamilyId: 'f1',
            people: {
              p1: { id: 'p1', name: '陈建国', gender: 'male', birthYear: 1980, deathYear: 1970 },
              p2: { id: 'p2', name: '陈小刚', gender: 'male', birthYear: 1975 },
              p3: { id: 'p3', name: '   ', gender: 'female' },
            },
            families: {
              f1: { id: 'f1', adults: ['p1'], children: ['p2'] },
            },
          },
          settings: defaultSettings,
        }),
      ),
    )
    const pubId = created.data.id

    const findings = envelope<Array<{ ruleId: string; personId: string | null }>>(
      await adapter(req('GET', `/publications/${pubId}/validation`)),
    )
    expect(findings.code).toBe(200)
    const ruleIds = findings.data.map(f => f.ruleId)
    expect(ruleIds).toContain('DEATH_BEFORE_BIRTH')
    expect(ruleIds).toContain('PARENT_YOUNGER_THAN_CHILD')
    expect(ruleIds).toContain('MISSING_NAME')
    expect(ruleIds).toContain('UNREACHED_PERSON')

    const p2Findings = envelope<Array<{ ruleId: string; personId: string | null }>>(
      await adapter(req('GET', `/publications/${pubId}/validation/person/p2`)),
    )
    expect(p2Findings.data.every(f => f.personId === 'p2')).toBe(true)
    expect(p2Findings.data.some(f => f.ruleId === 'PARENT_YOUNGER_THAN_CHILD')).toBe(true)
  })

  it('detects dangling family references in local consistency check', async () => {
    const adapter = createDesktopAxiosAdapter(new MemoryDesktopBackend())

    await adapter(
      req('POST', '/publications', {
        title: '林氏核查谱',
        subtitle: '',
        publication: {
          title: '林氏核查谱',
          subtitle: '',
          focusFamilyId: 'f1',
          people: {
            p1: { id: 'p1', name: '林芳', gender: 'female' },
          },
          families: {
            f1: { id: 'f1', adults: ['p1'], children: ['missing_child'] },
          },
        },
        settings: defaultSettings,
      }),
    )

    const report = envelope<{ totalIssues: number; issues: Array<{ type: string; personId: string }> }>(
      await adapter(req('GET', '/admin/check-consistency')),
    )
    expect(report.code).toBe(200)
    expect(report.data.totalIssues).toBe(1)
    expect(report.data.issues[0].type).toBe('DANGLING_FAMILY_MEMBER')
    expect(report.data.issues[0].personId).toBe('missing_child')
  })

  it('returns clean offline responses for online-only profile, history, sync, and collaboration routes', async () => {
    const adapter = createDesktopAxiosAdapter(new MemoryDesktopBackend())

    const me = envelope<{ username: string; nickname: string }>(await adapter(req('GET', '/auth/me')))
    expect(me.code).toBe(200)
    expect(me.data.nickname).toBe('本地用户')

    const profileMe = envelope<null>(await adapter(req('GET', '/profile/me')))
    expect(profileMe.code).toBe(404)

    const pwdChange = envelope<null>(
      await adapter(req('PUT', '/user/password', { oldPassword: 'a', newPassword: 'b' })),
    )
    expect(pwdChange.code).toBe(400)

    const history = envelope<unknown[]>(await adapter(req('GET', '/publications/1/history')))
    expect(history.code).toBe(200)
    expect(history.data).toEqual([])

    const syncReqs = envelope<unknown[]>(await adapter(req('GET', '/publications/1/sync-requests')))
    expect(syncReqs.code).toBe(200)
    expect(syncReqs.data).toEqual([])

    const reviews = envelope<unknown[]>(await adapter(req('GET', '/publications/1/reviews')))
    expect(reviews.code).toBe(200)
    expect(reviews.data).toEqual([])

    const logs = envelope<unknown[]>(await adapter(req('GET', '/admin/logs')))
    expect(logs.code).toBe(200)
    expect(logs.data).toEqual([])

    const mountSource = envelope<null>(await adapter(req('GET', '/publications/1/mount-source')))
    expect(mountSource.code).toBe(404)

    const split = envelope<null>(await adapter(req('POST', '/publications/1/branches/split', {})))
    expect(split.code).toBe(400)

    const redeem = envelope<null>(await adapter(req('POST', '/claims/redeem', { code: '12345678' })))
    expect(redeem.code).toBe(400)
  })
})
