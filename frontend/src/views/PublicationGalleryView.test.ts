import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, ref } from 'vue'
import PublicationGalleryView from './PublicationGalleryView.vue'
import { PUBLICATION_CONTEXT_KEY } from '../types/family'
import { stubObjectUrl } from '../test-utils/objectUrl'

const { listFamilyPhotosMock, fetchFamilyPhotoBlobUrlMock } = vi.hoisted(() => ({
  listFamilyPhotosMock: vi.fn(),
  fetchFamilyPhotoBlobUrlMock: vi.fn(),
}))

vi.mock('vue-router', () => ({
  useRouter: () => ({ push: vi.fn() }),
}))

vi.mock('../api/gallery', () => ({
  listFamilyPhotos: listFamilyPhotosMock,
  fetchFamilyPhotoBlobUrl: fetchFamilyPhotoBlobUrlMock,
  uploadFamilyPhoto: vi.fn(),
  updateFamilyPhoto: vi.fn(),
  deleteFamilyPhoto: vi.fn(),
  addFamilyPhotoTag: vi.fn(),
  deleteFamilyPhotoTag: vi.fn(),
}))

function createMockContext(pubId: number) {
  const serverPublicationId = ref<number | null>(pubId)
  return {
    serverPublicationId,
    isReadOnly: computed(() => false),
    canEdit: computed(() => true),
    pub: {
      publication: {
        title: '张氏家谱',
        subtitle: '',
        focusFamilyId: 'f1',
        people: {
          p1: { id: 'p1', name: '张大明', gender: 'male', birth: '1930', death: '', deceased: false, note: '' },
        },
        families: {
          f1: { id: 'f1', adults: ['p1'], children: [] },
        },
      },
    },
  }
}

describe('PublicationGalleryView', () => {
  let objectUrl: ReturnType<typeof stubObjectUrl> | null = null

  beforeEach(() => {
    vi.clearAllMocks()
    objectUrl = stubObjectUrl(() => 'blob:gallery-1')
  })

  afterEach(() => {
    objectUrl?.restore()
    objectUrl = null
  })

  it('reloads gallery when publicationId changes and revokes late blob URLs after unmount', async () => {
    let resolveLateBlob!: (url: string) => void
    const lateBlobPromise = new Promise<string>(resolve => {
      resolveLateBlob = resolve
    })

    listFamilyPhotosMock
      .mockResolvedValueOnce([
        {
          id: 1,
          publicationId: 10,
          imageUrl: '/api/publications/10/gallery/1/image',
          title: '1985年全家福',
          takenYear: 1985,
          takenDate: '1985-05-01',
          location: '合肥',
          story: '老宅门口合影',
          uploadedBy: 'root',
          createdAt: '2026-01-01',
          tags: [{ id: 101, personId: 'p1', personName: '张大明', posX: 0.5, posY: 0.5 }],
        },
      ])
      .mockResolvedValueOnce([
        {
          id: 2,
          publicationId: 20,
          imageUrl: '/api/publications/20/gallery/2/image',
          title: '2000年新春合影',
          takenYear: 2000,
          takenDate: '2000-02-05',
          location: '上海',
          story: '',
          uploadedBy: 'root',
          createdAt: '2026-01-02',
          tags: [],
        },
      ])

    fetchFamilyPhotoBlobUrlMock.mockResolvedValueOnce('blob:pub10-img1').mockReturnValueOnce(lateBlobPromise)

    const ctx = createMockContext(10)
    const wrapper = mount(PublicationGalleryView, {
      props: { publicationId: 10 },
      global: {
        provide: { [PUBLICATION_CONTEXT_KEY as symbol]: ctx },
      },
    })
    await flushPromises()

    expect(wrapper.text()).toContain('1985年全家福')
    expect(wrapper.text()).toContain('@张大明')

    // Switch publication: old blob revoked and new publication gallery loaded
    ctx.serverPublicationId.value = 20
    await wrapper.setProps({ publicationId: 20 })
    await flushPromises()

    expect(objectUrl?.revokeObjectURL).toHaveBeenCalledWith('blob:pub10-img1')
    expect(wrapper.text()).toContain('2000年新春合影')
    expect(wrapper.text()).not.toContain('1985年全家福')

    // Unmount before pub 20's blob finishes loading -> late resolved URL must be revoked immediately
    wrapper.unmount()
    resolveLateBlob('blob:pub20-late-img2')
    await flushPromises()
    expect(objectUrl?.revokeObjectURL).toHaveBeenCalledWith('blob:pub20-late-img2')
  })
})
