import { describe, expect, it, vi } from 'vitest'
import type { PublicationData } from '../../types/family'
import { buildPublicationBookModel } from './bookModel'
import {
  buildPublicationTypst,
  buildTypstFromBookModel,
  escapeTypstContent,
  escapeTypstString,
} from './bookTypstExport'

const fixedDate = { generatedDate: '2026年12月12日' }

function publication(): PublicationData {
  return {
    title: '归源族谱',
    subtitle: '长房续修',
    revision: 7,
    focusFamilyId: 'f1',
    people: {
      p1: {
        id: 'p1',
        name: '甲',
        gender: 'male',
        titleName: '守诚',
        clan: '长房',
        birth: '1900年',
        death: '1970年',
        age: '71岁',
        note: '迁居江南',
      },
      p2: { id: 'p2', name: '李', gender: 'female' },
      p3: { id: 'p3', name: '乙', gender: 'male', primaryParentFamilyId: 'f1', note: '承继两房' },
      p4: { id: 'p4', name: '丙', gender: 'female' },
      p5: { id: 'p5', name: '丁', gender: 'unknown' },
      p6: { id: 'p6', name: '生父', gender: 'male' },
      p7: { id: 'p7', name: '外婿', gender: 'male' },
      p8: { id: 'p8', name: '外孙', gender: 'male' },
      p9: { id: 'p9', name: '游子', gender: 'unknown' },
    },
    families: {
      f1: {
        id: 'f1',
        adults: ['p1', 'p2'],
        children: ['p3', 'p4', 'p5'],
        childRelations: { p3: 'adoptive', p4: 'foster' },
      },
      f2: { id: 'f2', adults: ['p6'], children: ['p3'], childRelations: { p3: 'co_heir' } },
      f3: { id: 'f3', adults: ['p7', 'p4'], children: ['p8'], branchMode: 'married-out' },
    },
    info: {
      description: '本支自甲公始，历代传承。',
      ancestralOrigin: '江南',
      hallName: '敦本堂',
      familyMotto: '慎终追远',
      revisionNotes: '据旧谱校订',
    },
  }
}

describe('Typst escaping', () => {
  it.each([
    '\\',
    '#',
    '*',
    '_',
    '$',
    '<',
    '>',
    '@',
    '[',
    ']',
    '`',
    '~',
    '=',
    '/',
    '-',
    '+',
    '.',
  ])('escapes the content metacharacter %s', character => {
    expect(escapeTypstContent(character)).toBe(`\\${character}`)
  })

  it('preserves ordinary Chinese text and content quotes', () => {
    expect(escapeTypstContent('甲公，字“守诚”，号"敦本"。')).toBe('甲公，字“守诚”，号"敦本"。')
  })

  it('escapes strings without treating their content as markup', () => {
    expect(escapeTypstString('\\ "#import"\r\n次行\n末行\r结束')).toBe('\\\\ \\"#import\\"\\n次行\\n末行\\n结束')
  })
})

describe('bookTypstExport', () => {
  it('builds a publishing-grade native Typst book with cover, preface, overview table, sticky headings and page-numbered index', () => {
    const typst = buildPublicationTypst(publication(), fixedDate)

    expect(typst).toContain('#set document(title: "归源族谱")')
    expect(typst).toContain('#set page(')
    expect(typst).toContain('paper: "a4"')
    expect(typst).toContain(
      'font: ("Noto Serif SC", "Noto Serif CJK SC", "Source Han Serif SC", "Songti SC", "STZhongsong", "STSong", "SimSun", "FangSong")',
    )
    expect(typst).toContain('lang: "zh"')
    expect(typst).toContain('region: "cn"')
    expect(typst).toContain('size: 11pt')
    expect(typst).toContain(
      '#show heading.where(level: 1): it => block(width: 100%, above: 1.9em, below: 1.1em, sticky: true)',
    )
    expect(typst).toContain('#page(header: none, footer: none, margin: 1.9cm)')
    expect(typst.match(/#rect\(width: 100%, height: 100%/g)).toHaveLength(2)
    expect(typst).toContain('#let accent = rgb("#9b2c2c")')
    expect(typst).toContain('[敦本堂 · 江南]')
    expect(typst).toContain('修订版本：7')
    expect(typst).toContain('编修日期：2026年12月12日')
    expect(typst).toContain('[归源族谱],\n        [敦本堂]')
    expect(typst).toContain('footer: context align(center)')
    expect(typst).toContain('counter(page).display("第 1 页 / 共 1 页", both: true)')

    // 谱序与家训
    expect(typst).toContain('= 谱序与家训')
    expect(typst).toContain('家\u3000训')
    expect(typst).toContain('慎终追远')
    expect(typst).toContain('本支自甲公始，历代传承。')
    expect(typst).toContain('堂号：敦本堂')
    expect(typst).toContain('原籍：江南')
    expect(typst).toContain('修订说明')
    expect(typst).toContain('据旧谱校订')

    // 目录与世系概览表
    expect(typst).toContain('#outline(title: [目\u3000录], indent: 1.5em, depth: 2)\n\n#pagebreak()')
    expect(typst).toContain('= 世系概览')
    expect(typst).toContain('#table(')
    expect(typst).toContain('table.header(')

    // 分世正文与人物锚点
    expect(typst).toContain('= 一世')
    expect(typst).toContain('本世凡一人')
    expect(typst).toContain('= 二世')
    expect(typst).toContain('#metadata("person") <p-0>')
    expect(typst).toContain('#text(size: 12.5pt, weight: "bold", fill: ink)[甲]')
    expect(typst).toContain('字（号）守诚 · 宗支：长房')
    expect(typst).toContain(
      '甲公，生于一九〇〇年，卒于一九七〇年，享年七十一岁，配李氏，生子一：嗣长子乙；生女一：养长女丙；子女一：长子女丁。',
    )
    expect(typst).toContain('#set text(size: 9.5pt, fill: rgb("#5c5850"))')
    expect(typst).toContain('附记：迁居江南')

    // 带真实页码跳转的双栏人名索引
    expect(typst).toContain('#pagebreak()\n\n= 人名索引\n\n#columns(2, gutter: 1.8em)')
    expect(typst).toContain('#link(<p-0>)[甲 #text(size: 9pt, fill: muted)[（一世）]]')
    expect(typst).toContain('#counter(page).at(<p-0>).first()')

    const markers = [
      '#page(header:',
      '= 谱序与家训',
      '#outline(',
      '= 世系概览',
      '= 一世',
      '= 二世',
      '= 其他人物',
      '= 人名索引',
    ]
    const positions = markers.map(marker => typst.indexOf(marker))
    expect(positions).toEqual([...positions].sort((left, right) => left - right))
    expect(typst).not.toContain('@preview')
    expect(typst).not.toMatch(/#set text\([^)]*\bdir:\s*ttb/)
    expect(typst.endsWith('\n')).toBe(true)
  })

  it('applies paper, accent, font size and index options', () => {
    const typst = buildPublicationTypst(publication(), {
      ...fixedDate,
      paper: 'b5',
      accent: 'ink',
      fontSizePt: 14,
      includeIndex: false,
    })

    expect(typst).toContain('paper: "jis-b5"')
    expect(typst).toContain('#let accent = rgb("#24231f")')
    expect(typst).not.toContain('#9b2c2c')
    expect(typst).toContain('size: 14pt')
    expect(typst).toContain('#set text(size: 12.5pt, fill: rgb("#5c5850"))')
    expect(typst).not.toContain('= 人名索引')
    expect(typst).not.toContain('#columns(')
  })

  it.each([9, 10.5, 14])('accepts a valid %s pt font size', fontSizePt => {
    expect(buildPublicationTypst(publication(), { ...fixedDate, fontSizePt })).toContain(`size: ${fontSizePt}pt`)
  })

  it.each([
    8.9,
    14.1,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    Number.NEGATIVE_INFINITY,
  ])('rejects an invalid %s pt font size', fontSizePt => {
    expect(() => buildPublicationTypst(publication(), { fontSizePt })).toThrow(RangeError)
  })

  it('defaults to the current local calendar date', () => {
    vi.useFakeTimers()
    try {
      vi.setSystemTime(new Date(2026, 0, 2, 12))
      expect(buildPublicationTypst(publication())).toContain('编修日期：2026年1月2日')
    } finally {
      vi.useRealTimers()
    }
  })

  it('escapes injected markup and string quotes independently and exactly once', () => {
    const data = publication()
    const unsafe = '#import *粗体* _斜体_ $x$ <label> @ref [块] \\ "引号"'
    const safeContent = '\\#import \\*粗体\\* \\_斜体\\_ \\$x\\$ \\<label\\> \\@ref \\[块\\] \\\\ "引号"'
    const safeString = '#import *粗体* _斜体_ $x$ <label> @ref [块] \\\\ \\"引号\\"'
    data.title = unsafe
    data.subtitle = unsafe
    for (const person of Object.values(data.people)) {
      person.name = unsafe
      person.titleName = unsafe
      person.clan = unsafe
      person.note = unsafe
      person.birth = unsafe
    }
    data.info = {
      description: unsafe,
      ancestralOrigin: unsafe,
      hallName: unsafe,
      familyMotto: unsafe,
      revisionNotes: unsafe,
    }
    const typst = buildPublicationTypst(data, { generatedDate: unsafe })
    const metadata = `#set document(title: "${safeString}")`

    expect(typst).toContain(metadata)
    expect(typst).toContain(`[${safeContent}]`)
    expect(typst).toContain(`附记：${safeContent}`)
    expect(typst).toContain(`堂号：${safeContent}`)
    expect(typst).toContain(`原籍：${safeContent}`)
    expect(typst).toContain(`[${safeContent}]`)
    expect(typst).toContain(`字（号）${safeContent} · 宗支：${safeContent}`)
    expect(typst).toContain(`生于${safeContent}`)
    expect(typst).toContain(`配${safeContent}`)
    expect(typst).toContain(`嗣长子${safeContent}`)
    expect(typst).toContain(`又系${safeContent}公名下（兼祧）`)
    expect(typst).toContain(`#link(<p-0>)[${safeContent} #text(size: 9pt, fill: muted)[（一世）]]`)
    expect(typst).toContain(`编修日期：${safeContent}`)
    expect(typst.replace(metadata, '')).not.toMatch(/(?<!\\)#import\b/)
    expect(typst).not.toContain('\\\\\\#import')
  })

  it.each([
    ['- 甲', '\\- 甲'],
    ['+ 甲', '\\+ 甲'],
    ['1. 甲', '1\\. 甲'],
    ['-- ...', '\\-\\- \\.\\.\\.'],
  ])('preserves literal list markers and punctuation in %s', (value, escaped) => {
    const data = publication()
    data.people.p1.name = value
    data.info = { description: value }
    const typst = buildPublicationTypst(data, fixedDate)

    expect(typst).toContain(`#text(size: 12.5pt, weight: "bold", fill: ink)[${escaped}]`)
    expect(typst).toContain(`${escaped}公，`)
    expect(typst).toContain(`#link(<p-0>)[${escaped} #text(size: 9pt, fill: muted)[（一世）]]`)
    expect(typst).toContain(escaped)
  })

  it('neutralizes comment delimiters as well as content-block and code escapes', () => {
    const data = publication()
    data.people.p1.note = '] // comment\n/* hide */ #panic("injected") [='
    const typst = buildPublicationTypst(data, fixedDate)

    expect(typst).toContain('附记：\\] \\/\\/ comment \\/\\* hide \\*\\/ \\#panic("injected") \\[\\=')
    expect(typst).not.toContain('#panic("injected") [=')
  })

  it('renders complex relationships and indexed entries from the same model without mutating it', () => {
    const data = publication()
    const model = buildPublicationBookModel(data)
    const before = JSON.stringify(model)
    const typst = buildTypstFromBookModel(model, fixedDate)

    expect(typst).toBe(buildPublicationTypst(data, fixedDate))
    expect(typst).toContain('另系归属：又系生父公名下（兼祧）。')
    expect(typst).toContain('附记：承继两房')
    expect(typst).toContain('生子一：嗣长子乙；生女一：养长女丙；子女一：长子女丁')
    expect(typst).toContain('适外婿公，生子一：长子外孙')
    expect(typst).toContain('生子一：兼祧长子乙')
    expect(typst).toContain('游子，世次不详。')
    for (const entry of [...model.generations.flatMap(section => section.entries), ...model.otherEntries]) {
      expect(typst).toContain(`${entry.name} #text(size: 9pt, fill: muted)[（${entry.generationLabel}）]`)
    }
    // appendix 模式输出独立《外嫁支录》
    const appendixTypst = buildPublicationTypst(data, { ...fixedDate, marriedOutMode: 'appendix' })
    expect(appendixTypst).toContain('= 外嫁支录')
    expect(appendixTypst).toContain('外孙公，外嫁支，外婿公、丙氏长子。')
    expect(typst).not.toContain('#link(<p-99>)')
    expect(JSON.stringify(model)).toBe(before)
  })

  it('escapes generation labels in a directly supplied model', () => {
    const model = buildPublicationBookModel(publication())
    model.generations[0].chineseLabel = '#panic("heading")'
    model.generations[0].entries[0].generationLabel = '[unsafe]'
    const typst = buildTypstFromBookModel(model, fixedDate)

    expect(typst).toContain('= \\#panic("heading")')
    expect(typst).toContain('（\\[unsafe\\]）')
  })

  it.each([
    undefined,
    {},
    { description: ' \r\n ', revisionNotes: ' ' },
  ])('omits the preface page when info has no content: %s', info => {
    const data = { ...publication(), info }
    const typst = buildPublicationTypst(data, fixedDate)

    expect(typst).not.toContain('= 谱序与家训')
    expect(typst).not.toContain('修订说明')
    expect(typst).toContain('[归源族谱],\n        [长房续修]')
  })

  it('omits overview, other-people headings and index for an empty book', () => {
    const typst = buildPublicationTypst(
      { title: '', subtitle: '', focusFamilyId: '', people: {}, families: {} },
      fixedDate,
    )

    expect(typst).toContain('#set document(title: "未命名族谱")')
    expect(typst).toContain('#outline(')
    expect(typst).not.toContain('= 世系概览')
    expect(typst).not.toContain('= 其他人物')
    expect(typst).not.toContain('= 人名索引')
  })
})
