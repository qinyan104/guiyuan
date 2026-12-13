import { mount } from '@vue/test-utils'
import { ref } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'

import WorkbenchHeader from './WorkbenchHeader.vue'
import { SYNC_STATUS_LABELS, type SyncStatus } from '../lib/syncStatusCopy'
import { PUBLICATION_CONTEXT_KEY } from '../types/family'

const push = vi.fn()

vi.mock('vue-router', () => ({
  useRoute: () => ({ params: { id: '7' } }),
  useRouter: () => ({ push }),
}))

function mountHeader(syncStatus: SyncStatus = 'saved') {
  return mount(WorkbenchHeader, {
    props: {
      currentUsername: 'root',
      syncStatus,
    },
    global: {
      provide: {
        [PUBLICATION_CONTEXT_KEY as symbol]: {
          currentAccessRole: ref('OWNER'),
          serverPublicationId: ref(42),
        },
      },
      stubs: {
        DarkModeToggle: true,
        CollaboratorManager: true,
        ExportDialog: true,
        Teleport: {
          template: '<div><slot /></div>',
        },
      },
    },
  })
}

describe('WorkbenchHeader', () => {
  afterEach(() => {
    push.mockReset()
  })

  it('opens and closes the research menu on click and outside click', async () => {
    const wrapper = mountHeader()

    await wrapper.findAll('.dropdown-trigger')[0].trigger('click')
    expect(wrapper.text()).toContain('导入 JSON')

    document.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await wrapper.vm.$nextTick()

    expect(wrapper.text()).not.toContain('导入 JSON')
  })

  it('closes open menus when Escape is pressed', async () => {
    const wrapper = mountHeader()

    await wrapper.findAll('.dropdown-trigger')[1].trigger('click')
    expect(wrapper.text()).toContain('出版数据')

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await wrapper.vm.$nextTick()

    expect(wrapper.text()).not.toContain('出版数据')
  })

  it('closes collaborator management with Escape', async () => {
    const wrapper = mountHeader()
    await wrapper
      .findAll('button')
      .find(button => button.text() === '协作者')
      ?.trigger('click')
    expect(wrapper.find('[role="dialog"][aria-label="协作者管理"]').exists()).toBe(true)

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    await wrapper.vm.$nextTick()
    expect(wrapper.find('[role="dialog"][aria-label="协作者管理"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('renders the shared sync-status copy so E2E assertions stay in sync', () => {
    for (const status of Object.keys(SYNC_STATUS_LABELS) as SyncStatus[]) {
      expect(mountHeader(status).get('.topbar__status-text').text()).toBe(SYNC_STATUS_LABELS[status])
    }
  })

  it('groups the four primary genealogy tools', () => {
    const wrapper = mountHeader()
    const group = wrapper.get('[role="group"][aria-label="谱系工具"]')

    expect(group.text()).toContain('统计')
    expect(group.text()).toContain('时间线')
    expect(group.text()).toContain('导入')
    expect(group.text()).toContain('导出')
  })
})
