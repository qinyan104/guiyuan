import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'

import AdminUserCreateForm from './AdminUserCreateForm.vue'

/**
 * 回归护栏：新增编委表单的“确认创建”必须走原生表单提交路径。
 *
 * 历史上 Batch 4 把 `<button type="submit">` 换成 `BaseButton`（默认 `type="button"`），
 * 点击后不再触发 `<form @submit>`，表单永远提交不出去，只在 9 分钟的 E2E 里才暴露。
 *
 * 只有挂到 document 上，jsdom 才会执行 submit 按钮的默认提交行为。
 */
const inputText = 'init-value'

async function mountFilledForm() {
  const wrapper = mount(AdminUserCreateForm, { attachTo: document.body })
  await wrapper.get('input[placeholder="输入登录账号"]').setValue('e2e_new_user')
  await wrapper.get('input[placeholder="设置初始密码"]').setValue(inputText)
  await wrapper.get('input[placeholder="选填"]').setValue('测试编委')
  return wrapper
}

describe('AdminUserCreateForm', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('emits submit with the typed values when 确认创建 is clicked', async () => {
    const wrapper = await mountFilledForm()

    await wrapper.get('button.base-btn--primary').trigger('click')

    const submitted = wrapper.emitted('submit')
    expect(submitted).toHaveLength(1)
    expect(submitted?.[0][0]).toMatchObject({
      username: 'e2e_new_user',
      nickname: '测试编委',
      role: 'USER',
    })
    const payload = submitted?.[0]?.[0] as { password: string } | undefined
    expect(payload?.password).toBe(inputText)
    wrapper.unmount()
  })

  it('emits cancel without submitting when 取消 is clicked', async () => {
    const wrapper = await mountFilledForm()

    await wrapper.get('button.base-btn--ghost').trigger('click')

    expect(wrapper.emitted('cancel')).toHaveLength(1)
    expect(wrapper.emitted('submit')).toBeUndefined()
    wrapper.unmount()
  })
})
