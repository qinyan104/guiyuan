/* eslint-disable vue/one-component-per-file */
import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter, RouterView } from 'vue-router'
import { defineComponent, h, inject } from 'vue'
import { describe, expect, it } from 'vitest'

import SampleLayout from './SampleLayout.vue'
import { PUBLICATION_CONTEXT_KEY } from '../types/family'

const ContextProbe = defineComponent({
  setup() {
    const context = inject(PUBLICATION_CONTEXT_KEY)
    if (!context) {
      throw new Error('SampleLayout 未提供发布上下文')
    }
    return () =>
      h(
        'div',
        { 'data-testid': 'probe' },
        [
          context.pub.publication.title,
          context.sampleId?.value ?? 'none',
          String(context.isReadOnly.value),
          String(context.serverPublicationId.value),
        ].join('|'),
      )
  },
})

const BlankPage = defineComponent({
  setup: () => () => h('div', { 'data-testid': 'blank-page' }),
})

const Host = defineComponent({
  setup: () => () => h(RouterView),
})

async function mountAt(path: string) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      {
        path: '/sample/:sampleId',
        component: SampleLayout,
        children: [
          { path: '', name: 'sample-preview', component: BlankPage },
          { path: 'stats', name: 'sample-stats', component: ContextProbe },
        ],
      },
    ],
  })

  await router.push(path)
  await router.isReady()

  const wrapper = mount(Host, { global: { plugins: [router] } })
  await flushPromises()
  return wrapper
}

describe('SampleLayout', () => {
  it('provides the selected sample as a read-only publication context', async () => {
    const wrapper = await mountAt('/sample/tang/stats')

    expect(wrapper.get('[data-testid="probe"]').text()).toBe('唐朝帝王世系图|tang|true|null')
  })

  it('renders a friendly fallback for unknown sample ids', async () => {
    const wrapper = await mountAt('/sample/unknown/stats')

    expect(wrapper.text()).toContain('未找到该范本')
    expect(wrapper.find('[data-testid="probe"]').exists()).toBe(false)
  })
})
