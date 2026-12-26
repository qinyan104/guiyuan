import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defaultSettings } from '../data/sampleFamily'
import { getPublication } from './publication'

const { getMock } = vi.hoisted(() => ({
  getMock: vi.fn(),
}))

vi.mock('./http', () => ({
  default: { get: getMock },
  unwrapApiResponse: async <T>(promise: Promise<{ data: { code: number; data: T } }>) => (await promise).data.data,
}))

describe('publication API load validation', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('fills missing or empty server settings with defaultSettings so legacy/split/imported publications load cleanly', async () => {
    getMock.mockResolvedValueOnce({
      data: {
        code: 200,
        data: {
          id: 901,
          revision: 1,
          publication: {
            title: '张氏支谱',
            subtitle: '',
            focusFamilyId: 'f1',
            people: {
              p1: { id: 'p1', name: '张大明', gender: 'male', birth: '', death: '', deceased: false, note: '' },
            },
            families: {
              f1: { id: 'f1', adults: ['p1'], children: [] },
            },
          },
          settings: {},
        },
      },
    })

    const result = await getPublication(901)
    expect(result.id).toBe(901)
    expect(result.settings.paper).toBe(defaultSettings.paper)
    expect(result.settings.cardWidth).toBe(defaultSettings.cardWidth)
    expect(result.settings.cardBackgroundColor).toBe(defaultSettings.cardBackgroundColor)
  })

  it('still rejects malformed non-object or invalid-type server settings', async () => {
    getMock.mockResolvedValueOnce({
      data: {
        code: 200,
        data: {
          id: 902,
          revision: 1,
          publication: {
            title: '张氏支谱',
            subtitle: '',
            focusFamilyId: 'f1',
            people: {
              p1: { id: 'p1', name: '张大明', gender: 'male', birth: '', death: '', deceased: false, note: '' },
            },
            families: {
              f1: { id: 'f1', adults: ['p1'], children: [] },
            },
          },
          settings: { cardWidth: 'not-a-number' },
        },
      },
    })

    await expect(getPublication(902)).rejects.toThrow('服务器返回的排版设置无效')
  })
})
