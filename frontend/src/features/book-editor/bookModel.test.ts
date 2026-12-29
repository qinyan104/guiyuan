import { describe, expect, it } from 'vitest'
import { createAdversarialChineseGenealogy } from '../../test-utils/adversarialChineseGenealogy'
import type { PublicationData } from '../../types/family'
import { buildPublicationBookModel, formatChineseNumber } from './bookModel'
import { buildPublicationMarkdown, buildPublicationBookModel as reexportedBuildModel } from './bookPublicationExport'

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
        isMarriedOutBranch: false,
        parentClause: undefined,
        titleName: '守诚',
        clan: '长房',
        lifeClauses: ['生于一九〇〇年', '卒于一九七〇年', '享年七十一岁'],
        marriages: [
          {
            familyId: 'f1',
            relationLabel: '配',
            branchMode: undefined,
            spouseName: '李氏',
            spouseSummary: undefined,
            childrenClause: '生子一：长子乙；生女一：长女丙；子女一：长子女丁',
          },
        ],
        spouses: ['李氏'],
        childrenClause: '生子一：长子乙；生女一：长女丙；子女一：长子女丁',
        extraParentClauses: [],
        mountClause: undefined,
        note: undefined,
      },
    ])
    expect(model.generations[1].entries[0]).toMatchObject({
      personId: 'p3',
      parentClause: '甲公长子',
      lifeClauses: ['生于一九二〇年一月二日'],
      note: '迁居某地',
    })
    expect(model.generations[1].entries[2].lifeClauses).toEqual(['卒年未详'])
    expect(model.marriedOutGenerations).toEqual([])
    expect(model.omittedMarriedOutCount).toBe(0)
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
    expect(entry.spouses).toEqual([raw])
    expect(entry.childrenClause).toBe(`生子一：长子${raw}；生女一：长女丙；子女一：长子女丁`)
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

  it('walks up from a focused branch to the topmost ancestor and respects primaryParentFamilyId', () => {
    const data = publication()
    data.people.p3.primaryParentFamilyId = 'f2'
    data.people.p6 = { id: 'p6', name: '生父', gender: 'male' }
    data.families.f2 = { id: 'f2', adults: ['p6'], children: ['p3'], childRelations: { p3: 'co_heir' } }
    data.focusFamilyId = 'f3'
    data.families.f3 = { id: 'f3', adults: ['p3'], children: [] }

    const modelPrimaryF2 = buildPublicationBookModel(data)
    expect(modelPrimaryF2.generations.map(section => section.generation)).toEqual([1, 2])
    expect(modelPrimaryF2.generations[0].entries[0].personId).toBe('p6')
    expect(modelPrimaryF2.generations[1].entries[0].extraParentClauses).toEqual(['又系甲公、李氏名下（另系）'])

    data.people.p3.primaryParentFamilyId = 'missing'
    const modelFallbackF1 = buildPublicationBookModel(data)
    expect(modelFallbackF1.generations[0].entries[0].personId).toBe('p1')
    expect(modelFallbackF1.generations[1].entries[0].extraParentClauses).toEqual(['又系生父公名下（兼祧）'])
  })

  it('supports all three married-out modes and uxorilocal branches accurately regardless of adult order', () => {
    const data = publication()
    data.people.p4 = { id: 'p4', name: '林萍儿', gender: 'female' }
    data.people.p6 = { id: 'p6', name: '陈书林', gender: 'male', birthYear: 1910, birthCalendar: 'lunar' }
    data.people.p7 = { id: 'p7', name: '陈明', gender: 'male' }
    // 女儿写在 adults[0] 也能准确识别外嫁支主系人物
    data.families.f2 = { id: 'f2', adults: ['p4', 'p6'], children: ['p7'], branchMode: 'married-out' }
    data.focusFamilyId = 'f2'

    // 1. 默认 stop-at-daughter：女儿保留在二世，外孙不续立传也不落入其他人物
    const stopModel = buildPublicationBookModel(data)
    expect(stopModel.generations.map(section => section.generation)).toEqual([1, 2])
    const daughterEntry = stopModel.generations[1].entries.find(e => e.personId === 'p4')
    expect(daughterEntry?.recordName).toBe('林萍儿')
    expect(daughterEntry?.parentClause).toBe('甲公长女')
    expect(daughterEntry?.marriages[0]).toMatchObject({
      relationLabel: '适',
      spouseName: '陈书林公',
      spouseSummary: '生于农历一九一〇年',
      childrenClause: '生子一：长子陈明',
    })
    expect(stopModel.omittedMarriedOutCount).toBe(1)
    expect(stopModel.marriedOutGenerations).toEqual([])
    expect(stopModel.otherEntries).toEqual([])

    // 2. appendix：单列《外嫁支录》
    const appendixModel = buildPublicationBookModel(data, { marriedOutMode: 'appendix' })
    expect(appendixModel.generations.map(section => section.generation)).toEqual([1, 2])
    expect(appendixModel.marriedOutGenerations).toHaveLength(1)
    expect(appendixModel.marriedOutGenerations[0].entries[0]).toMatchObject({
      personId: 'p7',
      isMarriedOutBranch: true,
      parentClause: '林萍儿、陈书林公长子',
    })
    expect(appendixModel.omittedMarriedOutCount).toBe(0)

    // 3. inline：同世并录并标外嫁支
    const inlineModel = buildPublicationBookModel(data, { marriedOutMode: 'inline' })
    expect(inlineModel.generations.map(section => section.generation)).toEqual([1, 2, 3])
    expect(inlineModel.generations[2].entries[0]).toMatchObject({
      personId: 'p7',
      isMarriedOutBranch: true,
    })

    // 4. 招婿支 uxorilocal：始终留在主世系
    data.families.f2.branchMode = 'uxorilocal'
    const uxorModel = buildPublicationBookModel(data)
    expect(uxorModel.generations.map(section => section.generation)).toEqual([1, 2, 3])
    expect(uxorModel.generations[1].entries.find(e => e.personId === 'p4')?.marriages[0].relationLabel).toBe('招赘')
    expect(uxorModel.generations[1].entries.find(e => e.personId === 'p4')?.childrenClause).toBe(
      '生子一：长子陈明（招婿支）',
    )
  })

  it('extracts remarriages, spouse biographies, lunar/year dates, sons-before-daughters, and mount points', () => {
    const data: PublicationData = {
      title: '测试宗谱',
      subtitle: '',
      focusFamilyId: 'f1',
      people: {
        p1: {
          id: 'p1',
          name: '梁波',
          gender: 'male',
          birthYear: 1889,
          birthCalendar: 'lunar',
          deathYear: 1960,
          isMountPoint: true,
          mountPointTarget: {
            publicationId: 9,
            publicationTitle: '南房支谱',
            mountSummary: { publicationId: 9, personCount: 42 },
          },
        },
        w1: { id: 'w1', name: '马云', gender: 'female', birth: '1891年', note: '贤淑持家' },
        w2: { id: 'w2', name: '王', gender: 'female', deathYear: 1972 },
        c1: { id: 'c1', name: '林萍儿', gender: 'female' },
        c2: { id: 'c2', name: '胡华儿', gender: 'male' },
        c3: { id: 'c3', name: '郑鑫', gender: 'male' },
        c4: { id: 'c4', name: '梁华', gender: 'female' },
        c5: { id: 'c5', name: '梁安', gender: 'male' },
      },
      families: {
        f1: { id: 'f1', adults: ['p1', 'w1'], children: ['c1', 'c2', 'c3', 'c4'], adultRelations: { w1: 'primary' } },
        f2: { id: 'f2', adults: ['p1', 'w2'], children: ['c5'], adultRelations: { w2: 'remarried' } },
      },
    }

    const md = buildPublicationMarkdown(data)
    expect(md).toContain('生于农历一八八九年，卒于一九六〇年')
    expect(md).toContain(
      '元配马云（生于一八九一年，附记：贤淑持家），生子二：长子胡华儿、次子郑鑫；生女二：长女林萍儿、次女梁华',
    )
    expect(md).toContain('继配王氏（卒于一九七二年），生子一：长子梁安')
    expect(md).toContain('支谱衔接：下接支谱《南房支谱》（凡四十二人）')
    // 全名女性不强拼「氏」，且带父母溯源
    expect(md).toContain('### 林萍儿\n\n林萍儿，梁波公长女。')
    expect(md).toContain('### 梁华\n\n梁华，梁波公次女。')
    expect(md).toContain('### 胡华儿\n\n胡华儿公，梁波公长子。')
    expect(md).toContain('### 郑鑫\n\n郑鑫公，梁波公次子。')
  })

  it('keeps names ending in 公 intact and normalizes four-digit lunar years', () => {
    const model = buildPublicationBookModel(createAdversarialChineseGenealogy())
    expect(model.otherEntries.find(entry => entry.personId === 'p17')?.recordName).toBe('周失考公')
    expect(model.generations[0].entries[0].spouses).toContain('程氏淑贞')
    expect(model.generations[0].entries[0].marriages[0].spouseSummary).toContain('生于农历一九〇〇年')
  })

  it('counts sons across a father’s ordered marriages for parentage', () => {
    const data = publication()
    data.people.w2 = { id: 'w2', name: '王', gender: 'female' }
    data.people.p6 = { id: 'p6', name: '戊', gender: 'male' }
    data.families.f2 = {
      id: 'f2',
      adults: ['p1', 'w2'],
      children: ['p6'],
      adultRelations: { w2: 'remarried' },
    }
    const model = buildPublicationBookModel(data)
    const sons = model.generations[1].entries.filter(entry => ['p3', 'p6'].includes(entry.personId))
    expect(sons.map(entry => entry.parentClause)).toEqual(['甲公长子', '甲公次子'])
  })

  it('keeps the primary generation on cross-generation adoption and co-heir paths', () => {
    const people: PublicationData['people'] = {
      a: { id: 'a', name: '甲', gender: 'male' },
      b: { id: 'b', name: '乙', gender: 'male' },
      c: { id: 'c', name: '丙', gender: 'male', primaryParentFamilyId: 'f1' },
    }
    const data: PublicationData = {
      title: '',
      subtitle: '',
      focusFamilyId: 'f1',
      people,
      families: {
        f1: { id: 'f1', adults: ['a'], children: ['b', 'c'] },
        f2: { id: 'f2', adults: ['b'], children: ['c'], childRelations: { c: 'co_heir' } },
      },
    }
    const model = buildPublicationBookModel(data)
    expect(model.generations[1].entries.find(entry => entry.personId === 'c')?.generation).toBe(2)
    expect(model.generations[1].entries.find(entry => entry.personId === 'c')?.parentClause).toBe('甲公次子')
    expect(model.generations[2]).toBeUndefined()
  })

  it('still reports contradictory unmarked biological parentage', () => {
    const data: PublicationData = {
      title: '',
      subtitle: '',
      focusFamilyId: 'f1',
      people: {
        a: { id: 'a', name: '甲', gender: 'male' },
        b: { id: 'b', name: '乙', gender: 'male' },
        c: { id: 'c', name: '丙', gender: 'male' },
      },
      families: {
        f1: { id: 'f1', adults: ['a'], children: ['b', 'c'] },
        f2: { id: 'f2', adults: ['b'], children: ['c'] },
      },
    }
    expect(() => buildPublicationBookModel(data)).toThrow('世系关系冲突：丙 世代不一致')
  })

  it('retains cycle and incomplete-lineage errors verbatim', () => {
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
  })
})

describe('Markdown output formatting', () => {
  it('renders complete structured genealogy prose with parentage and sons-before-daughters ordering', () => {
    expect(buildPublicationMarkdown(publication())).toBe(`# 测试族谱

> 甲房

## 谱序

本支自甲公始。

原籍某地，堂号某堂，家训为“慎终追远”。

修订说明：初次整理

## 凡例

1. 本谱世次依承系脉络自上而下编排，共二世，入谱五人（第三修）。
2. 生卒纪年除注明农历者外均用公元纪年，正文以汉字书写；世次不详者另列于后。
3. 女儿记「适某」及所生子女，外孙及以下不另立传。
4. 配偶依原配、继配、招赘、外嫁分别称配、元配、继配、招赘、适；兼祧、嗣养等另系关系以主家庭承系，其余列入附记。
5. 书末附人名索引，按世次列名，便于检索。

## 世系表

| 世次 | 姓名 | 支系 | 承系 | 配偶 | 子女 |
| --- | --- | --- | --- | --- | --- |
| 一世 | 甲 | — | — | 李氏 | 生子一：长子乙；生女一：长女丙；子女一：长子女丁 |
| 二世 | 乙 | — | 甲公长子 | — | — |
| 二世 | 丙 | — | 甲公长女 | — | — |
| 二世 | 丁 | — | 甲公长子女 | — | — |

## 一世

### 甲

甲公，字（号）守诚，系长房，生于一九〇〇年，卒于一九七〇年，享年七十一岁，配李氏，生子一：长子乙；生女一：长女丙；子女一：长子女丁。

## 二世

### 乙

乙公，甲公长子，生于一九二〇年一月二日，附记：迁居某地。

### 丙

丙氏，甲公长女。

### 丁

丁，甲公长子女，卒年未详。

## 人名索引

- 甲（一世）
- 乙（二世）
- 丙（二世）
- 丁（二世）
`)
  })

  it('escapes Markdown and HTML angle brackets while normalizing whitespace', () => {
    const data: PublicationData = {
      title: '  #谱\\*_[名]\r\n<堂>  ',
      subtitle: '',
      focusFamilyId: '',
      people: { p: { id: 'p', name: '甲*', gender: 'male', note: '#记\\_[文]\n<原文>' } },
      families: {},
    }

    expect(buildPublicationMarkdown(data)).toBe(
      '# \\#谱\\\\\\*\\_\\[名\\] &lt;堂&gt;\n\n' +
        '## 凡例\n\n' +
        '1. 本谱世次依承系脉络自上而下编排，共一世，入谱一人（初修本）。\n' +
        '2. 生卒纪年除注明农历者外均用公元纪年，正文以汉字书写；世次不详者另列于后。\n' +
        '3. 女儿记「适某」及所生子女，外孙及以下不另立传。\n' +
        '4. 配偶依原配、继配、招赘、外嫁分别称配、元配、继配、招赘、适；兼祧、嗣养等另系关系以主家庭承系，其余列入附记。\n' +
        '5. 书末附人名索引，按世次列名，便于检索。\n\n' +
        '## 世系表\n\n' +
        '| 世次 | 姓名 | 支系 | 承系 | 配偶 | 子女 |\n' +
        '| --- | --- | --- | --- | --- | --- |\n' +
        '| 一世 | 甲\\* | — | — | — | — |\n\n' +
        '## 一世\n\n' +
        '### 甲\\*\n\n' +
        '甲\\*公，附记：\\#记\\\\\\_\\[文\\] &lt;原文&gt;。\n\n' +
        '## 人名索引\n\n' +
        '- 甲\\*（一世）\n',
    )
  })

  it('cleanly ignores whitespace-only optional fields instead of emitting broken punctuation', () => {
    const data = publication()
    data.people.p1.titleName = ' \n '
    data.people.p1.clan = ' '
    data.info = { ancestralOrigin: ' ', hallName: ' ', familyMotto: ' ', revisionNotes: ' ' }
    const md = buildPublicationMarkdown(data)

    expect(md).not.toContain('原籍，堂号')
    expect(md).not.toContain('字（号），系，')
    expect(md).toContain('甲公，生于一九〇〇年')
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
