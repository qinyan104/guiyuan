import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { AVATAR_PALETTES, getAvatarLabel, getAvatarPaletteClass } from '../utils/avatar'
import UserAvatar from './UserAvatar.vue'

describe('avatar utility', () => {
  it('takes the last two characters for Chinese names to avoid same-surname collisions', () => {
    expect(getAvatarLabel('史五存')).toEqual({ text: '五存', isHanzi: true })
    expect(getAvatarLabel('诸葛孔明')).toEqual({ text: '孔明', isHanzi: true })
    expect(getAvatarLabel('张伟')).toEqual({ text: '张伟', isHanzi: true })
    expect(getAvatarLabel('李')).toEqual({ text: '李', isHanzi: true })
  })

  it('extracts clean initials for Latin usernames and multi-word names', () => {
    expect(getAvatarLabel('root')).toEqual({ text: 'R', isHanzi: false })
    expect(getAvatarLabel('e2e_test')).toEqual({ text: 'ET', isHanzi: false })
    expect(getAvatarLabel('John Doe')).toEqual({ text: 'JD', isHanzi: false })
  })

  it('returns empty label for blank or symbol-only strings', () => {
    expect(getAvatarLabel('')).toEqual({ text: '', isHanzi: false })
    expect(getAvatarLabel('   ---   ')).toEqual({ text: '', isHanzi: false })
  })

  it('returns deterministic low-saturation palette classes for the same seed', () => {
    const first = getAvatarPaletteClass('alice')
    const second = getAvatarPaletteClass('ALICE ')
    expect(first).toBe(second)
    expect(AVATAR_PALETTES).toContain(first)
  })
})

describe('UserAvatar', () => {
  it('renders Chinese last-two-character label and neutral icon when name is empty', () => {
    const named = mount(UserAvatar, { props: { name: '史五存', seed: 'shi' } })
    expect(named.text()).toBe('五存')

    const empty = mount(UserAvatar, { props: { name: '' } })
    expect(empty.text()).toBe('')
    expect(empty.find('svg').exists()).toBe(true)
  })

  it('falls back to default label when avatar image fails to load and recovers on new src', async () => {
    const wrapper = mount(UserAvatar, {
      props: {
        src: '/broken-avatar.png',
        name: '史五存',
      },
    })

    const img = wrapper.find('img')
    expect(img.exists()).toBe(true)

    await img.trigger('error')
    expect(wrapper.find('img').exists()).toBe(false)
    expect(wrapper.text()).toBe('五存')

    await wrapper.setProps({ src: '/fresh-avatar.png' })
    expect(wrapper.find('img').exists()).toBe(true)
  })
})
