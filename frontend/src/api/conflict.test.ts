import { describe, expect, it } from 'vitest'
import { asPublicationConflict } from './conflict'

describe('asPublicationConflict', () => {
  it('maps a 409 response into a typed conflict object', () => {
    const conflict = asPublicationConflict({
      response: {
        status: 409,
        data: { code: 409, message: 'Publication is stale. Reload before saving.' },
      },
      config: { method: 'put', url: '/publications/7' },
    })

    expect(conflict).toEqual({
      kind: 'publication-conflict',
      publicationId: 7,
      message: 'Publication is stale. Reload before saving.',
    })
  })

  it('includes the latest person snapshot and row version for a person conflict', () => {
    const person = { id: 'p1', name: '服务端姓名', gender: 'male', note: '新备注' }
    expect(
      asPublicationConflict({
        response: {
          status: 409,
          data: {
            message: '该人物已被他人修改',
            data: { personId: 'p1', personVersion: 4, person },
          },
        },
        config: { url: '/publications/7/people/p1' },
      }),
    ).toEqual({
      kind: 'publication-conflict',
      publicationId: 7,
      message: '该人物已被他人修改',
      personConflict: { personId: 'p1', personVersion: 4, serverPerson: person },
    })
  })

  it.each([
    null,
    {},
    { personId: 1, personVersion: 4, person: {} },
    { personId: 'p1', personVersion: '4', person: {} },
    { personId: 'p1', personVersion: Number.NaN, person: {} },
    { personId: 'p1', personVersion: 4, person: null },
    { personId: 'p1', personVersion: 4, person: [] },
  ])('keeps an incomplete person payload on the ordinary conflict path: %j', data => {
    const conflict = asPublicationConflict({
      response: { status: 409, data: { data } },
      config: { url: '/publications/7' },
    })
    expect(conflict?.kind).toBe('publication-conflict')
    expect(conflict).not.toHaveProperty('personConflict')
  })

  it('returns null for non-409 errors', () => {
    expect(asPublicationConflict({ response: { status: 404 } })).toBeNull()
  })

  it('returns null for non-publication URLs', () => {
    expect(
      asPublicationConflict({
        response: { status: 409 },
        config: { url: '/auth/login' },
      }),
    ).toBeNull()
  })

  it('returns null for malformed errors', () => {
    expect(asPublicationConflict(null)).toBeNull()
    expect(asPublicationConflict({})).toBeNull()
  })
})
