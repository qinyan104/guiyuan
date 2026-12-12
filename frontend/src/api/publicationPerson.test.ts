import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('./http', () => ({
  default: { get: vi.fn(), put: vi.fn() },
  unwrapApiResponse: async (promise: Promise<{ data: { code: number; message?: string; data: unknown } }>) => {
    const resp = await promise
    if (resp.data.code !== 200) throw new Error(resp.data.message || '操作失败')
    return resp.data.data
  },
}))

import type { PersonAtomicPayload } from '../features/persistence/personAtomicSave'
import { asPublicationConflict } from './conflict'
import http from './http'
import { updatePublicationPerson } from './publication'

const payload: PersonAtomicPayload = {
  name: '张三',
  gender: 'male',
  birth: null,
  death: null,
  birthYear: null,
  deathYear: null,
  birthCalendar: null,
  deathCalendar: null,
  deceased: null,
  age: null,
  titleName: null,
  clan: null,
  note: '补一行生平',
  highlightRole: null,
  avatarUrl: '',
  expectedPersonVersion: 4,
}

describe('updatePublicationPerson', () => {
  beforeEach(() => {
    vi.mocked(http.put).mockReset()
  })

  it('走单人物原子接口并回传新修订号与人物版本', async () => {
    vi.mocked(http.put).mockResolvedValue({
      data: { code: 200, data: { newRevision: 12, personVersion: 5 } },
    })

    await expect(updatePublicationPerson(7, 'p1', payload)).resolves.toEqual({
      newRevision: 12,
      personVersion: 5,
    })
    expect(http.put).toHaveBeenCalledWith('/publications/7/people/p1', payload)
  })

  it('人物 id 中的特殊字符会被转义，不会拼出错误路径', async () => {
    vi.mocked(http.put).mockResolvedValue({
      data: { code: 200, data: { newRevision: 2, personVersion: 1 } },
    })

    await updatePublicationPerson(7, 'p 1/x', payload)

    expect(http.put).toHaveBeenCalledWith('/publications/7/people/p%201%2Fx', payload)
  })

  it('单人物接口返回 409 时也被识别为族谱冲突，复用同一套冲突恢复体验', () => {
    const conflict = asPublicationConflict({
      response: { status: 409, data: { message: '该人物已被他人修改，请刷新后重试。' } },
      config: { url: '/publications/7/people/p1' },
    })

    expect(conflict).toEqual({
      kind: 'publication-conflict',
      publicationId: 7,
      message: '该人物已被他人修改，请刷新后重试。',
    })
  })
})
