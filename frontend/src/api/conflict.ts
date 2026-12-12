import type { Person } from '../types/family'

export interface PersonConflictPayload {
  personId: string
  personVersion: number
  serverPerson: Person
}

export interface PublicationConflict {
  kind: 'publication-conflict'
  publicationId: number | null
  message: string
  personConflict?: PersonConflictPayload
}

interface HttpConflictLike {
  response?: { status?: number; data?: { message?: string; data?: unknown } }
  config?: { url?: string }
}

function parsePersonConflict(data: unknown): PersonConflictPayload | undefined {
  if (typeof data !== 'object' || data === null) return undefined
  const { personId, personVersion, person } = data as Record<string, unknown>
  if (
    typeof personId !== 'string' ||
    typeof personVersion !== 'number' ||
    !Number.isFinite(personVersion) ||
    typeof person !== 'object' ||
    person === null ||
    Array.isArray(person)
  ) {
    return undefined
  }
  return { personId, personVersion, serverPerson: person as Person }
}

function asHttpConflictLike(error: unknown): HttpConflictLike {
  return typeof error === 'object' && error !== null ? (error as HttpConflictLike) : {}
}

export function asPublicationConflict(error: unknown): PublicationConflict | null {
  const httpError = asHttpConflictLike(error)
  const status = httpError.response?.status
  const url = httpError.config?.url ?? ''
  if (status !== 409 || !url.includes('/publications/')) return null

  const match = url.match(/\/publications\/(\d+)/)
  const personConflict = parsePersonConflict(httpError.response?.data?.data)
  return {
    kind: 'publication-conflict',
    publicationId: match ? Number(match[1]) : null,
    message: httpError.response?.data?.message || 'Publication is stale. Reload before saving.',
    ...(personConflict ? { personConflict } : {}),
  }
}
