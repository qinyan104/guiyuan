import { describe, expect, it } from 'vitest'
import type { PublicationData } from '../../types/family'
import { buildPublicationBookModel, formatChineseNumber } from './bookModel'
import { buildPublicationBookModel as reexportedBuildModel, buildPublicationMarkdown } from './bookPublicationExport'

function publication(): PublicationData {
  return {
    title: '测试族谱',
    subtitle: '甲房',
    revision: 3,
    focusFamilyId: 'f1',
    people: {
      p1: {
        id: 'p1',
        name: '甲',
        gender: 'male',
        birth: '1900年',
        death: '1970年',
        age: '71岁',
        titleName: '守诚',
        clan: '长房',
      },
      p2: { id: 'p2', name: '李', gender: 'female' },
      p3: { id: 'p3', name: '乙', gender: 'male', birth: '1920-1-2', note: '迁居某地' },
      p4: { id: 'p4', name: '丙', gender: 'female' },
      p5: { id: 'p5', name: '丁', gender: 'unknown', deceased: true },
    },
    families: { f1: { id: 'f1', adults: ['p1', 'p2'], children: ['p3', 'p4', 'p5'] } },
    info: {
      description: '本支自甲公始。',
      ancestralOrigin: '某地',
      hallName: '某堂',
      familyMotto: '慎终追远',
      revisionNotes: '初次整理',
    },
  }
}

describe('buildPublicationBookModel', () => {
  it('extracts a structured, one-based book without repeating spouses', () => {
    const model = buildPublicationBookModel(publication())

    expect(reexportedBuildModel).toBe(buildPublicationBookModel)
    expect(model).toMatchObject({ title: '测试族谱', subtitle: '甲房', revision: 3, totalPeopleCount: 5 })
    expect(model.preface).toEqual({
      description: '本支自甲公始。',
      ancestralOrigin: '某地',
      hallName: '某堂',
      familyMotto: '慎终追远',
      identitySentence: '原籍某地，堂号某堂，家训为“慎终追远”。',
      revisionNotes: '初次整理',
    })
    expect(model.generations.map(section => [section.generation, section.chineseLabel])).toEqual([
      [1, '一世'],
      [2, '二世'],
    ])
    expect(model.generations[0].entries).toEqual([
      {
        personId: 'p1',
        name: '甲',
        recordName: '甲公',
        generation: 1,
        generationLabel: '一世',
        titleName: '守诚',
        clan: '长房',
        lifeClauses: ['生于一九〇〇年', '卒于一九七〇年', '享年七十一岁'],
        spouses: ['李氏'],
        childrenClause: '生子女三：长子乙、次女丙、三子女丁',
        extraParentClauses: [],
        note: undefined,
      },
    ])
    expect(model.generations[1].entries[0]).toMatchObject({
      personId: 'p3',
      lifeClauses: ['生于一九二〇年一月二日'],
      note: '迁居某地',
    })
    expect(model.generations[1].entries[2].lifeClauses).toEqual(['卒年未详'])
    expect(model.otherEntries).toEqual([])
  })

  it('only trims and folds newlines, leaving renderer syntax untouched', () => {
    const data = publication()
    const raw = '#import *粗体* _斜体_ $x$ <label> @ref [块] \\ "引号" `代码` ~ ='
    data.title = `  ${raw}\r\n续  `
    data.subtitle = ` ${raw} `
    data.people.p1.name = ` ${raw} `
    data.people.p1.titleName = ` ${raw} `
    data.people.p1.clan = ` ${raw} `
    data.people.p1.note = ` ${raw}\n续 `
    data.people.p1.birth = ` ${raw} `
    data.people.p2.name = raw
    data.people.p3.name = raw
    data.info = {
      description: ` ${raw}\r\n续 `,
      ancestralOrigin: raw,
      hallName: raw,
      familyMotto: raw,
      revisionNotes: raw,
    }
    const before = JSON.stringify(data)
    const model = buildPublicationBookModel(data)
    const entry = model.generations[0].entries[0]

    expect(model.title).toBe(`${raw} 续`)
    expect(model.subtitle).toBe(raw)
    expect(entry).toMatchObject({ name: raw, recordName: `${raw}公`, titleName: raw, clan: raw, note: `${raw} 续` })
    expect(entry.lifeClauses).toEqual([`生于${raw}`, '卒于一九七〇年', '享年七十一岁'])
    expect(entry.spouses).toEqual([`${raw}氏`])
    expect(entry.childrenClause).toBe(`生子女三：长子${raw}、次女丙、三子女丁`)
    expect(model.preface?.identitySentence).toBe(`原籍${raw}，堂号${raw}，家训为“${raw}”。`)
    expect(model.preface?.description).toBe(`${raw} 续`)
    expect(model.preface?.revisionNotes).toBe(raw)
    expect(JSON.stringify(data)).toBe(before)
  })

  it('defaults missing metadata and keeps unknown generations explicit', () => {
    const data: PublicationData = {
      title: '',
      subtitle: '',
      focusFamilyId: 'f1',
      people: {
        p1: { id: 'p1', name: '', gender: 'unknown' },
        p2: { id: 'p2', name: '游子', gender: 'male' },
      },
      families: { f1: { id: 'f1', adults: ['p1'], children: [] } },
      info: {},
    }
    const model = buildPublicationBookModel(data)

    expect(model).toMatchObject({ title: '未命名族谱', revision: 0, totalPeopleCount: 2, preface: null })
    expect(model.generations[0].entries[0]).toMatchObject({ name: '未命名', recordName: '未命名', generation: 1 })
    expect(model.otherEntries[0]).toMatchObject({ name: '游子', generation: null, generationLabel: '世次不详' })
    expect(buildPublicationBookModel({ ...data, people: {}, families: {} }).generations).toEqual([])
  })

  it('uses primary parents, falling back to the first valid family for an invalid declaration', () => {
    const data = publication()
    data.people.p3.primaryParentFamilyId = 'f2'
    data.people.p6 = { id: 'p6', name: '生父', gender: 'male' }
    data.families.f2 = { id: 'f2', adults: ['p6'], children: ['p3'], childRelations: { p3: 'co_heir' } }
    data.focusFamilyId = 'f3'
    data.families.f3 = { id: 'f3', adults: ['p3'], children: [] }

    expect(buildPublicationBookModel(data).generations[0].entries[0].extraParentClauses).toEqual([
      '又系甲、李名下（另系）',
    ])
    data.people.p3.primaryParentFamilyId = 'missing'
    expect(buildPublicationBookModel(data).generations[0].entries[0].extraParentClauses).toEqual([
      '又系生父名下（兼祧）',
    ])
  })

  it.each(['married-out', 'uxorilocal'] as const)('preserves %s branches and focused entry generations', mode => {
    const data = publication()
    data.people.p6 = { id: 'p6', name: '配偶', gender: 'unknown' }
    data.people.p7 = { id: 'p7', name: '后人', gender: 'male' }
    const entryId = mode === 'married-out' ? 'p4' : 'p3'
    data.families.f2 = {
      id: 'f2',
      adults: mode === 'married-out' ? ['p6', entryId] : [entryId, 'p6'],
      children: ['p7'],
      branchMode: mode,
    }
    data.focusFamilyId = 'f2'
    const model = buildPublicationBookModel(data)

    expect(model.generations.map(section => section.generation)).toEqual([2, 3])
    expect(model.generations[0].entries[0].personId).toBe(entryId)
    expect(model.generations[0].entries[0].childrenClause).toBe(
      `生子一：长子后人（${mode === 'married-out' ? '外嫁支' : '招婿支'}）`,
    )
  })

  it('retains cycle, incomplete-lineage and generation-conflict errors verbatim', () => {
    const people: PublicationData['people'] = {
      a: { id: 'a', name: '甲', gender: 'male' },
      b: { id: 'b', name: '乙', gender: 'male' },
      c: { id: 'c', name: '丙', gender: 'male' },
    }
    const data: PublicationData = { title: '', subtitle: '', focusFamilyId: 'f1', people, families: {} }
    data.families = {
      f1: { id: 'f1', adults: ['a'], children: ['b'] },
      f2: { id: 'f2', adults: ['b'], children: ['a'] },
    }
    expect(() => buildPublicationBookModel(data)).toThrow('世系关系存在循环：甲')
    data.families = {
      f1: { id: 'f1', adults: ['b'], children: [] },
      f2: { id: 'f2', adults: [], children: ['b'] },
    }
    expect(() => buildPublicationBookModel(data)).toThrow('世系关系不完整：无法确定 乙 的承系长辈')
    data.families = {
      f1: { id: 'f1', adults: ['a'], children: ['b', 'c'] },
      f2: { id: 'f2', adults: ['b'], children: ['c'] },
    }
    expect(() => buildPublicationBookModel(data)).toThrow('世系关系冲突：丙 世代不一致')
  })
})

describe('Markdown byte compatibility', () => {
  it('matches the complete pre-refactor document, including whitespace and final newline', () => {
    expect(buildPublicationMarkdown(publication())).toBe(
      '# 测试族谱\n\n> 甲房\n\n## 谱序\n\n本支自甲公始。\n\n原籍某地，堂号某堂，家训为“慎终追远”。\n\n修订说明：初次整理\n\n## 一世\n\n### 甲\n\n甲公，字（号）守诚，系长房，生于一九〇〇年，卒于一九七〇年，享年七十一岁，配李氏，生子女三：长子乙、次女丙、三子女丁。\n\n## 二世\n\n### 乙\n\n乙公，生于一九二〇年一月二日，附记：迁居某地。\n\n### 丙\n\n丙氏。\n\n### 丁\n\n丁，卒年未详。\n',
    )
  })

  it('escapes Markdown once while preserving literal HTML and normalized whitespace', () => {
    const data: PublicationData = {
      title: '  #谱\\*_[名]\r\n<堂>  ',
      subtitle: '',
      focusFamilyId: '',
      people: { p: { id: 'p', name: '甲*', gender: 'male', note: '#记\\_[文]\n<原文>' } },
      families: {},
    }

    expect(buildPublicationMarkdown(data)).toBe(
      '# \\#谱\\\\\\*\\_\\[名\\] <堂>\n\n## 一世\n\n### 甲\\*\n\n甲\\*公，附记：\\#记\\\\\\_\\[文\\] <原文>。\n',
    )
  })

  it('preserves legacy truthiness for whitespace-only optional fields', () => {
    const data = publication()
    data.people.p1.titleName = ' \n '
    data.people.p1.clan = ' '
    data.info = { ancestralOrigin: ' ', hallName: ' ', familyMotto: ' ', revisionNotes: ' ' }

    expect(buildPublicationMarkdown(data)).toContain('原籍，堂号，家训为“”。')
    expect(buildPublicationMarkdown(data)).toContain('甲公，字（号），系，生于')
  })
})

describe('formatChineseNumber', () => {
  it.each([
    [0, '0'],
    [1, '一'],
    [10, '十'],
    [11, '十一'],
    [20, '二十'],
    [101, '一百零一'],
    [1001, '一千零一'],
    [10000, '一万'],
    [12.9, '十二'],
    [1e9, '1000000000'],
    [-1, '-1'],
    [Number.NaN, ''],
    [Number.POSITIVE_INFINITY, ''],
  ])('formats %s as %s without changing the original number rules', (value, expected) => {
    expect(formatChineseNumber(value)).toBe(expected)
  })
})
