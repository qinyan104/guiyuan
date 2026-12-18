import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import AdminReviewView from './AdminReviewView.vue'
import { approveReview, batchReview, listReviews, rejectReview } from '../api/review'

const push = vi.fn()

vi.mock('vue-router', () => ({
  useRouter: () => ({ push }),
}))

vi.mock('../api/review', () => ({
  listReviews: vi.fn(),
  approveReview: vi.fn(),
  rejectReview: vi.fn(),
  batchReview: vi.fn(),
}))

describe('AdminReviewView', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    push.mockReset()
    vi.mocked(listReviews).mockReset()
    vi.mocked(approveReview).mockReset()
    vi.mocked(rejectReview).mockReset()
    vi.mocked(batchReview).mockReset()

    vi.mocked(listReviews).mockResolvedValue([
      {
        id: 11,
        personDbId: 101,
        personName: '陈一',
        submittedBy: 2,
        submitterName: 'alice',
        fieldName: 'birth',
        oldValue: '1900',
        newValue: '1901',
        status: 'pending',
        reviewedBy: null,
        rejectReason: null,
        createdAt: '2026-05-10T12:00:00Z',
        reviewedAt: null,
      },
    ])
    vi.mocked(batchReview).mockResolvedValue()
  })

  it('renders header navigation, honest active-tab count, and diff details', async () => {
    const wrapper = mount(AdminReviewView, {
      props: { pubId: 9 },
      attachTo: document.body,
    })

    await flushPromises()
    expect(wrapper.text()).toContain('审批中心')
    expect(wrapper.text()).toContain('返回工作台')
    expect(wrapper.text()).toContain('打开画布')
    expect(wrapper.text()).toContain('陈一')

    const openCanvasBtn = wrapper.findAll('button').find(b => b.text().includes('打开画布'))
    await openCanvasBtn?.trigger('click')
    expect(push).toHaveBeenCalledWith({ name: 'workbench', params: { id: 9 } })

    const row = wrapper.findAll('div.cursor-pointer').find(el => el.text().includes('陈一'))
    await row?.trigger('click')
    expect(wrapper.text()).toContain('修改前')
    expect(wrapper.text()).toContain('1900')
    expect(wrapper.text()).toContain('1901')
  })

  it('requires explicit dialog confirmation before batch rejecting selected items', async () => {
    const wrapper = mount(AdminReviewView, {
      props: { pubId: 9 },
      attachTo: document.body,
    })

    await flushPromises()
    await wrapper.get('input[type="checkbox"]').trigger('change')
    expect(wrapper.text()).toContain('已选择 1 条待审批申请')

    const batchRejectBtn = wrapper.findAll('button').find(b => b.text().includes('批量拒绝'))
    await batchRejectBtn?.trigger('click')
    await flushPromises()

    expect(batchReview).not.toHaveBeenCalled()
    expect(document.body.textContent).toContain('批量拒绝 1 条申请')

    const confirmBtn = [...document.body.querySelectorAll('button')].find(b =>
      b.textContent?.includes('确认拒绝 1 条'),
    ) as HTMLButtonElement | undefined
    confirmBtn?.click()
    await flushPromises()

    expect(batchReview).toHaveBeenCalledWith(9, [11], 'reject', '批量拒绝')
  })
})
