import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import type { PersonConflictState } from '../composables/usePublicationPersistence'
import { buildPersonConflictDiffRows } from '../features/conflict/personConflictDiff'
import type { Person } from '../types/family'
import PersonConflictDialog from './PersonConflictDialog.vue'

const localPerson: Person = {
  id: 'p1',
  name: '张三',
  gender: 'male',
  note: '我的备注',
  rowVersion: 1,
}
const conflict: PersonConflictState = {
  personId: 'p1',
  personVersion: 4,
  localPersonSnapshot: localPerson,
  serverPerson: { ...localPerson, name: '张三丰', note: '他人的备注', rowVersion: 4 },
  message: '该人物已被他人修改',
}

function mountDialog(isReadOnly = false) {
  return mount(PersonConflictDialog, {
    props: { visible: true, conflict, isReadOnly },
    global: { stubs: { Teleport: true } },
  })
}

describe('buildPersonConflictDiffRows', () => {
  it('只展示不同的资料，忽略标识、同步令牌与家庭挂载字段', () => {
    expect(
      buildPersonConflictDiffRows(localPerson, {
        ...localPerson,
        name: '张三丰',
        dbId: 99,
        rowVersion: 4,
        primaryParentFamilyId: 'f2',
        isMountPoint: true,
        mountPointTarget: { publicationId: 9 },
      }),
    ).toEqual([{ field: 'name', label: '姓名', localValue: '张三', serverValue: '张三丰' }])
  })

  it('覆盖所有资料字段并以可读文字呈现枚举、清空、布尔值和零年份', () => {
    const rows = buildPersonConflictDiffRows(localPerson, {
      id: 'p1',
      name: '李四',
      gender: 'female',
      birth: '春日',
      death: '冬日',
      birthYear: 0,
      deathYear: 80,
      birthCalendar: 'lunar',
      deathCalendar: 'solar',
      deceased: false,
      age: '八十',
      titleName: '子山',
      clan: '东支',
      highlightRole: 'heir',
      avatarUrl: '/new-avatar.png',
    })
    expect(rows.map(row => row.field)).toEqual([
      'name',
      'gender',
      'birth',
      'death',
      'birthYear',
      'deathYear',
      'birthCalendar',
      'deathCalendar',
      'deceased',
      'age',
      'titleName',
      'clan',
      'note',
      'highlightRole',
      'avatarUrl',
    ])
    expect(rows.find(row => row.field === 'gender')?.serverValue).toBe('女')
    expect(rows.find(row => row.field === 'birthCalendar')?.serverValue).toBe('农历')
    expect(rows.find(row => row.field === 'deceased')?.serverValue).toBe('在世')
    expect(rows.find(row => row.field === 'birthYear')?.serverValue).toBe('0')
    expect(rows.find(row => row.field === 'highlightRole')?.serverValue).toBe('储君')
    expect(rows.find(row => row.field === 'note')?.serverValue).toBe('未填写')
  })

  it('将未填写和空字符串视为相同，仍保留真实的文本差异', () => {
    expect(buildPersonConflictDiffRows({ ...localPerson, birth: '' }, localPerson)).toEqual([])
    expect(buildPersonConflictDiffRows({ ...localPerson, note: '我的备注\n' }, localPerson)).toHaveLength(1)
  })
})

describe('PersonConflictDialog', () => {
  it('提供双栏字段对比并发出两个显式解决事件', async () => {
    const wrapper = mountDialog()
    expect(wrapper.find('[role="dialog"]').attributes('aria-label')).toBe('解决人物资料冲突')
    expect(wrapper.findAll('tbody tr')).toHaveLength(2)
    expect(wrapper.text()).toContain('我的修改')
    expect(wrapper.text()).toContain('服务端最新')
    await wrapper.get('[data-testid="accept-server-person"]').trigger('click')
    expect(wrapper.emitted('acceptServer')).toHaveLength(1)
    expect(wrapper.emitted('overwriteLocal')).toBeUndefined()
    await wrapper.get('[data-testid="overwrite-local-person"]').trigger('click')
    expect(wrapper.emitted('overwriteLocal')).toHaveLength(1)
    wrapper.unmount()
  })

  it('稍后处理或关闭只隐藏弹窗，不选择任何解决方式', async () => {
    const wrapper = mountDialog()
    await wrapper
      .findAll('button')
      .find(button => button.text() === '稍后处理')
      ?.trigger('click')
    await wrapper.get('button[aria-label="关闭"]').trigger('click')
    expect(wrapper.emitted('update:visible')).toEqual([[false], [false]])
    expect(wrapper.emitted('acceptServer')).toBeUndefined()
    expect(wrapper.emitted('overwriteLocal')).toBeUndefined()
    wrapper.unmount()
  })

  it('只读模式禁用两个解决按钮', async () => {
    const wrapper = mountDialog(true)
    const accept = wrapper.get('[data-testid="accept-server-person"]')
    const overwrite = wrapper.get('[data-testid="overwrite-local-person"]')
    expect(accept.attributes('disabled')).toBeDefined()
    expect(overwrite.attributes('disabled')).toBeDefined()
    await accept.trigger('click')
    await overwrite.trigger('click')
    expect(wrapper.emitted('acceptServer')).toBeUndefined()
    expect(wrapper.emitted('overwriteLocal')).toBeUndefined()
    wrapper.unmount()
  })

  it('资料相同但版本变化时展示说明，空冲突不打开弹窗', async () => {
    const wrapper = mountDialog()
    await wrapper.setProps({ conflict: { ...conflict, serverPerson: { ...localPerson, rowVersion: 4 } } })
    expect(wrapper.find('table').exists()).toBe(false)
    expect(wrapper.text()).toContain('双方资料内容相同')
    await wrapper.setProps({ conflict: null })
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
    wrapper.unmount()
  })
})
