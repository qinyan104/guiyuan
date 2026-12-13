import { describe, expect, it } from 'vitest'
import { parseBatchChildrenInput } from './batchChildrenParser'

describe('parseBatchChildrenInput', () => {
  it('splits Chinese and ASCII commas and newlines and reads both gender suffix forms', () => {
    expect(parseBatchChildrenInput(' 周明德(男)，周蕙兰（女）\n周明远, 周小云 ( 女 ) ')).toEqual([
      { name: '周明德', gender: 'male' },
      { name: '周蕙兰', gender: 'female' },
      { name: '周明远', gender: 'unknown' },
      { name: '周小云', gender: 'female' },
    ])
  })

  it('ignores empty entries and defaults unmarked names to unknown gender', () => {
    expect(parseBatchChildrenInput(' ,，\n 张三 \r\n  ')).toEqual([{ name: '张三', gender: 'unknown' }])
    expect(parseBatchChildrenInput(' \n，, ')).toEqual([])
  })
})
