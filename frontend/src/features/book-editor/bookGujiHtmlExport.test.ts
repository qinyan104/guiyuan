import { describe, expect, it, vi } from 'vitest'
import { createAdversarialChineseGenealogy } from '../../test-utils/adversarialChineseGenealogy'
import type { PublicationData } from '../../types/family'
import {
  buildGujiBookFromModel,
  buildGujiHtmlFromBookModel,
  buildPublicationGujiHtml,
  escapeGujiHtml,
  formatGujiChineseDate,
  type GujiBookOptions,
} from './bookGujiHtmlExport'
import { buildPublicationBookModel } from './bookModel'

const fixedDate = { generatedDate: '2026年12月12日' }

function publication(): PublicationData {
  return {
    title: '归源族谱',
    subtitle: '长房续修',
    revision: 7,
    focusFamilyId: 'f1',
    people: {
      p1: { id: 'p1', name: '甲', gender: 'male', titleName: '守诚', clan: '长房', birth: '1900年', note: '迁居江南' },
      p2: { id: 'p2', name: '李', gender: 'female' },
      p3: { id: 'p3', name: '乙', gender: 'male', primaryParentFamilyId: 'f1', note: '承继两房' },
      p4: { id: 'p4', name: '丙', gender: 'female' },
      p5: { id: 'p5', name: '生父', gender: 'male' },
      p6: { id: 'p6', name: '外婿', gender: 'male' },
      p7: { id: 'p7', name: '外孙', gender: 'male' },
      p8: { id: 'p8', name: '游子', gender: 'unknown' },
    },
    families: {
      f1: { id: 'f1', adults: ['p1', 'p2'], children: ['p3', 'p4'], childRelations: { p3: 'adoptive', p4: 'foster' } },
      f2: { id: 'f2', adults: ['p5'], children: ['p3'], childRelations: { p3: 'co_heir' } },
      f3: { id: 'f3', adults: ['p6', 'p4'], children: ['p7'], branchMode: 'married-out' },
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

function parse(html: string): Document {
  return new DOMParser().parseFromString(html, 'text/html')
}

describe('escapeGujiHtml & formatGujiChineseDate', () => {
  it.each([
    ['&', '&amp;'],
    ['<', '&lt;'],
    ['>', '&gt;'],
    ['"', '&quot;'],
    ["'", '&#39;'],
  ])('escapes %s exactly once', (input, output) => {
    expect(escapeGujiHtml(input)).toBe(output)
  })

  it('keeps plain text and renderer-specific punctuation intact', () => {
    expect(escapeGujiHtml('甲 # * _ $ @ [块] \\')).toBe('甲 # * _ $ @ [块] \\')
    expect(escapeGujiHtml('&lt;')).toBe('&amp;lt;')
  })

  it('converts standard dates into vertical-friendly Chinese numerals', () => {
    expect(formatGujiChineseDate('2026年12月12日')).toBe('二〇二六年十二月十二日')
    expect(formatGujiChineseDate('2027-01-02')).toBe('二〇二七年一月二日')
  })
})

describe('buildPublicationGujiHtml', () => {
  it('renders a classic 3-panel title leaf, centered banxin spreads, full ruled grids, and dual-line jiazhu', () => {
    const html = buildPublicationGujiHtml(publication(), fixedDate)
    const doc = parse(html)

    expect(html).toContain('<!doctype html>')
    expect(doc.documentElement.lang).toBe('zh-CN')
    expect(doc.title).toBe('归源族谱 · 古籍竖排')
    expect(html).toContain('writing-mode: vertical-rl')
    expect(html).toContain('text-orientation: mixed')
    expect(html).toContain('border: 2.2px solid var(--rule)')
    expect(html).toContain('border: 0.75px solid var(--rule)')
    expect(html).toContain('border-left: 0.6px solid var(--rule-soft)')

    // 极简清刻牌记封面叶：无版心、无冗余角饰，带全中文纪年与篆韵朱文 2x2 SVG 方印
    const cover = doc.querySelector('.book-leaf--cover')
    expect(cover).not.toBeNull()
    expect(cover?.querySelector('.banxin')).toBeNull()
    expect(cover?.querySelectorAll('.cover-corner')).toHaveLength(0)
    expect(cover?.querySelector('h1')?.textContent).toBe('归源族谱')
    expect(cover?.querySelector('.cover-subtitle')?.textContent).toBe('长房续修')
    expect(cover?.querySelector('.cover-colophon')?.textContent).toBe('敦本堂藏版')
    expect(cover?.querySelector('svg.cover-stamp--square')).not.toBeNull()
    expect(cover?.textContent).toContain('二〇二六年十二月十二日')
    expect(cover?.textContent).toContain('第七修')

    // 正文筒子叶：书耳 + 居中版心 + 左右双半叶各铺满 12 列界行栏线（清刻十二行本）
    const contentLeaves = [...doc.querySelectorAll('.book-leaf:not(.book-leaf--cover)')]
    expect(contentLeaves.length).toBeGreaterThanOrEqual(2)
    for (const leaf of contentLeaves) {
      expect(leaf.querySelectorAll('.book-ear')).toHaveLength(1)
      expect(leaf.querySelectorAll('.banxin')).toHaveLength(1)
      expect(leaf.querySelectorAll('.fish-tail')).toHaveLength(2)
      expect(leaf.querySelectorAll('.half-leaf--right .guji-col')).toHaveLength(12)
      expect(leaf.querySelectorAll('.half-leaf--left .guji-col')).toHaveLength(12)
    }
    expect(doc.querySelector('.guji-col--roll .roll-title')?.textContent).toBe('归源族谱')
    expect(doc.querySelector('.guji-col--roll .roll-sub')?.textContent).toBe('世系传略')
    // 跨世书叶版心准确标示世次范围
    expect(contentLeaves[1]?.querySelector('.banxin-vol')?.textContent).toBe('一世至二世')

    // 阴文卷标与正文内容完整（默认外嫁支仅记出嫁与子女，不续立三世传）
    expect([...doc.querySelectorAll('h2')].map(node => node.textContent)).toEqual(['谱序', '一世', '二世', '其他人物'])
    const preface = doc.querySelector('[aria-label="谱序书叶"]')?.textContent
    expect(preface).toContain('本支自甲公始，历代传承。')
    expect(preface).toContain('堂号：敦本堂')
    expect(preface).toContain('原籍：江南')
    expect(preface).toContain('家训：慎终追远')
    expect(preface).toContain('〔修订说明：据旧谱校订〕')

    // 真·双行小字夹注
    const jiazhuText = [...doc.querySelectorAll('.guji-col--jiazhu')].map(node => node.textContent).join('')
    expect(jiazhuText).toContain('〔附记：迁居江南〕')
    expect(jiazhuText).toContain('〔另系归属：又系生父公名下（兼祧）。〕')
    expect(doc.querySelectorAll('.jiazhu-grid .jiazhu-line').length).toBeGreaterThanOrEqual(2)
  })

  it.each([
    ['a4', 16],
    ['b5', 13],
  ] as const)('fits the long roll title and 世系传略 within the %s column', (paper, maxFontPx) => {
    const data = createAdversarialChineseGenealogy()
    const doc = parse(buildPublicationGujiHtml(data, { ...fixedDate, paper }))
    const roll = doc.querySelector('.guji-col--roll')
    const title = roll?.querySelector<HTMLElement>('.roll-title')

    expect(title?.textContent).toBe(data.title)
    expect(roll?.querySelector('.roll-sub')?.textContent).toBe('世系传略')
    expect(doc.querySelector('style')?.textContent).toMatch(
      /\.roll-sub\s*\{[^}]*flex-shrink: 0;[^}]*white-space: nowrap;/,
    )
    expect(Number.parseFloat(title?.style.fontSize ?? '')).toBeGreaterThan(0)
    expect(Number.parseFloat(title?.style.fontSize ?? '')).toBeLessThanOrEqual(maxFontPx)
  })

  it('scales even longer roll titles while keeping the complete title and subtitle', () => {
    const data = createAdversarialChineseGenealogy()
    data.title = `${data.title}${data.title}`
    const doc = parse(buildPublicationGujiHtml(data, fixedDate))
    const title = doc.querySelector<HTMLElement>('.guji-col--roll .roll-title')

    expect(title?.textContent).toBe(data.title)
    expect(Number.parseFloat(title?.style.fontSize ?? '')).toBeLessThan(8)
    expect(doc.querySelector('.guji-col--roll .roll-sub')?.textContent).toBe('世系传略')
  })

  it.each(['fangsong', 'songti', 'kaiti'] as const)('uses Extension B serif fallback for rare names in %s', font => {
    const doc = parse(buildPublicationGujiHtml(createAdversarialChineseGenealogy(), { ...fixedDate, font }))
    const css = doc.querySelector('style')?.textContent ?? ''
    const fallback = '"SimSun-ExtB", "Source Han Serif SC", "Noto Serif CJK SC", "Songti SC", serif'

    expect(doc.body.textContent).toContain('周䶮瑒')
    for (const property of ['body', 'display', 'name', 'accent']) {
      expect(css).toContain(`--font-${property}:`)
      expect(css.match(new RegExp(`--font-${property}: ([^;]+);`))?.[1]).toContain(fallback)
    }
  })

  it('uses zhusilan and wusilan palettes on clean white paper and supports font and punctuation presets', () => {
    const red = buildPublicationGujiHtml(publication(), fixedDate)
    const black = buildPublicationGujiHtml(publication(), {
      ...fixedDate,
      style: 'wusilan',
      font: 'songti',
      punctStyle: 'ink',
    })
    const kaiti = buildPublicationGujiHtml(publication(), { ...fixedDate, font: 'kaiti', punctStyle: 'zhudian' })

    for (const color of ['#9c251e', '#161412', '#47423c']) expect(red).toContain(color)
    for (const color of ['#21201d', '#151412', '#46433d']) expect(black).toContain(color)
    expect(black).toContain('--rule: #21201d')
    expect(red).toContain('data-font-style="fangsong"')
    expect(red).toContain('data-punct-style="zhudian"')
    expect(red).toContain('"STFangsong"')
    expect(black).toContain('data-font-style="songti"')
    expect(black).toContain('data-punct-style="ink"')
    expect(black).toContain('"STZhongsong"')
    expect(kaiti).toContain('data-font-style="kaiti"')
    expect(kaiti).toContain('"STKaiti"')
    expect(red).toContain('--paper: #ffffff')
    expect(red).toContain('--paper-stage: #f2f3f5')
    expect(red).toContain('@media print')
    expect(red).toContain('print-color-adjust: exact')
    expect(red).toContain('-webkit-print-color-adjust: exact')
  })

  it('scales leaves down on narrow screens and restores full size when printed', () => {
    const html = buildPublicationGujiHtml(publication(), fixedDate)

    expect(html).toContain('--leaf-zoom: 1')
    expect(html).toContain('zoom: var(--leaf-zoom)')
    for (const [query, zoom] of [
      ['@media screen and (max-width: 1020px)', '0.84'],
      ['@media screen and (max-width: 820px)', '0.62'],
      ['@media screen and (max-width: 560px)', '0.4'],
    ]) {
      expect(html).toContain(`${query} { :root { --leaf-zoom: ${zoom}; } }`)
    }
    expect(html).toContain(':root { --paper: #ffffff; --paper-stage: #ffffff; --leaf-zoom: 1; }')
  })

  it('scales long numeric titles cleanly and keeps digits upright without changing textContent', () => {
    const data = publication()
    data.title = '性能测试 - 500人'
    data.subtitle = '自动生成，共 500 人'
    const doc = parse(buildPublicationGujiHtml(data, fixedDate))
    const h1 = doc.querySelector('h1')

    expect(h1?.textContent).toBe('性能测试 - 500人')
    expect(h1?.className).toContain('cover-title--md')
    expect(h1?.querySelector('.v-num')?.textContent).toBe('500')
    expect(h1?.querySelector('.v-dash')?.textContent).toBe('-')
  })

  it.each([
    ['a4', 'A4', 12],
    ['b5', 'B5', 11],
  ] as const)('sets %s landscape margins and exact half-leaf column count (%d)', (paper, expected, colsPerHalf) => {
    const html = buildPublicationGujiHtml(publication(), { ...fixedDate, paper })
    const doc = parse(html)

    expect(html).toContain(`@page { size: ${expected} landscape; margin: 12mm; }`)
    expect(html).toContain('break-before: page')
    expect(html).toContain('.book-leaf:first-child { break-before: auto; }')
    const firstSpread = doc.querySelector('.book-leaf:not(.book-leaf--cover)')
    expect(firstSpread?.querySelectorAll('.half-leaf--right .guji-col')).toHaveLength(colsPerHalf)
    expect(firstSpread?.querySelectorAll('.half-leaf--left .guji-col')).toHaveLength(colsPerHalf)
  })

  it('removes fish-tail SVGs when disabled while keeping banxin rules and text', () => {
    const doc = parse(buildPublicationGujiHtml(publication(), { ...fixedDate, showFishTail: false }))

    expect(doc.querySelector('.fish-tail')).toBeNull()
    expect(doc.querySelector('.banxin-title')?.textContent).toBe('归源族谱')
    expect(doc.querySelectorAll('.banxin-rule').length).toBeGreaterThanOrEqual(2)
  })

  it('renders complex relationships from the same unmodified model', () => {
    const data = publication()
    const model = buildPublicationBookModel(data)
    const before = JSON.stringify(model)
    const html = buildGujiHtmlFromBookModel(model, fixedDate)
    const doc = parse(html)
    const text = [...doc.querySelectorAll('.guji-col')].map(node => node.textContent ?? '').join('')

    expect(html).toBe(buildPublicationGujiHtml(data, fixedDate))
    expect(text).toContain('生子一：嗣长子乙；生女一：养长女丙')
    expect(text).toContain('适外婿公，生子一：长子外孙')
    expect(text).toContain('生子一：兼祧长子乙')
    expect(text).toContain('〔另系归属：又系生父公名下（兼祧）。〕')
    expect(text).toContain('〔附记：承继两房〕')
    expect(text).toContain('游子，世次不详。')
    for (const entry of [...model.generations.flatMap(section => section.entries), ...model.otherEntries]) {
      expect([...doc.querySelectorAll('h3.person-name')].map(node => node.textContent)).toContain(entry.name)
    }
    // appendix 模式独立输出《外嫁支录》书叶
    const appendixDoc = parse(buildPublicationGujiHtml(data, { ...fixedDate, marriedOutMode: 'appendix' }))
    expect([...appendixDoc.querySelectorAll('h2')].map(node => node.textContent)).toContain('外嫁支录·三世')
    expect(JSON.stringify(model)).toBe(before)
  })

  it('never interprets malicious text in metadata, people, notes, volume labels or date as markup', () => {
    const raw = '<img src=x onerror=alert(1)></style><script>alert("x")</script>&\''
    const data = publication()
    data.title = raw
    data.subtitle = raw
    data.people.p1.name = raw
    data.people.p1.titleName = raw
    data.people.p1.clan = raw
    data.people.p1.birth = raw
    data.people.p1.note = raw
    data.people.p2.name = raw
    data.people.p3.name = raw
    data.info = { description: raw, ancestralOrigin: raw, hallName: raw, familyMotto: raw, revisionNotes: raw }
    const model = buildPublicationBookModel(data)
    model.generations[0].chineseLabel = raw
    const html = buildGujiHtmlFromBookModel(model, { generatedDate: raw })
    const doc = parse(html)

    expect(html.toLowerCase()).not.toContain('<script')
    expect(doc.querySelectorAll('script, img, iframe, link, object, embed')).toHaveLength(0)
    expect(doc.querySelectorAll('style')).toHaveLength(1)
    expect(html.match(/<\/style>/g)).toHaveLength(1)
    expect(html).toContain(escapeGujiHtml(raw))
    expect(doc.title).toBe(`${raw} · 古籍竖排`)
    expect(doc.querySelector('h1')?.textContent).toBe(raw)
    expect(doc.querySelector('h2')?.textContent).toBe('谱序')
    expect([...doc.querySelectorAll('h2')].some(node => node.textContent === raw)).toBe(true)
    expect(doc.querySelector('.cover-meta')?.textContent).toContain(raw)
    for (const element of doc.querySelectorAll('*')) {
      expect([...element.attributes].some(attribute => /^on/i.test(attribute.name))).toBe(false)
      expect(
        [...element.attributes].some(attribute =>
          ['src', 'srcset', 'href', 'action', 'formaction'].includes(attribute.name),
        ),
      ).toBe(false)
    }
    expect(html).not.toContain('\\#')
  })

  it.each([undefined, {}, { description: ' \r\n ', revisionNotes: ' ' }])('omits an empty preface: %s', info => {
    const doc = parse(buildPublicationGujiHtml({ ...publication(), info }, fixedDate))

    expect(doc.querySelector('[aria-label="谱序书叶"]')).toBeNull()
    expect(doc.querySelector('.cover-colophon')?.textContent).toBe('合族重修藏版')
    expect(doc.querySelector('[aria-label="一世书叶"]')).not.toBeNull()
  })

  it.each(['a4', 'b5'] as const)('paginates very long notes across bounded %s spreads without losing text', paper => {
    const data = publication()
    const note = '长附记𠮷，传承不断。'.repeat(250)
    data.people.p1.note = note
    const doc = parse(buildPublicationGujiHtml(data, { ...fixedDate, paper }))
    const noteText = [...doc.querySelectorAll('.guji-col--jiazhu')].map(node => node.textContent).join('')
    const contentLeaves = [...doc.querySelectorAll('.book-leaf:not(.book-leaf--cover)')]

    expect(contentLeaves.length).toBeGreaterThan(2)
    expect(noteText).toContain(`〔附记：${note}〕`)
    for (const leaf of contentLeaves) {
      expect(leaf.querySelectorAll('.guji-col')).toHaveLength(paper === 'a4' ? 24 : 22)
    }
  })

  it('never starts a column with closing punctuation, strands opening brackets, or splits 4-digit Chinese years', () => {
    const data = publication()
    data.people.p1.birth = '一八八二年三月十二日'
    data.people.p1.death = '一九五六年冬月廿四日'
    data.people.p1.note = '长附记，句读测试。'.repeat(6)
    const doc = parse(buildPublicationGujiHtml(data, fixedDate))
    const lines = [...doc.querySelectorAll('.person-lead-line, .guji-col--body p, .jiazhu-line')]
      .map(node => node.textContent ?? '')
      .filter(Boolean)

    expect(lines.length).toBeGreaterThan(6)
    for (const text of lines) {
      expect('。，、；：）」』〕】》…—·%,.;:!?)]}'.includes(text.charAt(0))).toBe(false)
      expect('（「『〔【《'.includes(text.charAt(text.length - 1))).toBe(false)
    }
    expect(lines.some(line => line.includes('一八八二年'))).toBe(true)
    expect(lines.join('')).toContain('一八八二年三月十二日')
    expect(lines.join('')).toContain('〔附记：长附记，句读测试。')
  })

  it('uses a local Chinese numeral date by default', () => {
    vi.useFakeTimers()
    try {
      vi.setSystemTime(new Date(2027, 0, 2, 12))
      const doc = parse(buildPublicationGujiHtml(publication()))
      expect(doc.querySelector('.cover-meta')?.textContent).toBe('二〇二七年一月二日')
    } finally {
      vi.useRealTimers()
    }
  })

  it('exports a valid cover for an empty book with no empty volumes', () => {
    const doc = parse(
      buildPublicationGujiHtml(
        { title: '', subtitle: '', revision: 0, focusFamilyId: '', people: {}, families: {} },
        fixedDate,
      ),
    )

    expect(doc.querySelector('h1')?.textContent).toBe('未命名族谱')
    expect(doc.querySelectorAll('.book-leaf')).toHaveLength(1)
    expect(doc.querySelector('h2')).toBeNull()
  })

  it('converts parenthetical spouse dates into inline double-column jiazhu without splitting 4-digit years', () => {
    const data = publication()
    data.people.p2.birth = '1885年'
    data.people.p2.death = '1962年'
    data.people.p9 = { id: 'p9', name: '林静宜', gender: 'female', birth: '1938年' }
    data.families.f4 = { id: 'f4', adults: ['p3', 'p9'], children: [] }

    const model = buildPublicationBookModel(data)
    const onResult = buildGujiBookFromModel(model, fixedDate)
    const onDoc = parse(onResult.html)
    const inlineNotes = [...onDoc.querySelectorAll('.inline-jiazhu')]

    expect(onResult.leafCount).toBe(onDoc.querySelectorAll('.book-leaf').length)
    expect(onResult.html).toContain('data-inline-jiazhu="on"')
    expect(inlineNotes.length).toBeGreaterThanOrEqual(2)
    // 逗号分列：生于一八八五年， / 卒于一九六二年
    expect(inlineNotes[0]?.querySelector('.ij-sub--r')?.textContent).toBe('生于一八八五年，')
    expect(inlineNotes[0]?.querySelector('.ij-sub--l')?.textContent).toBe('卒于一九六二年')
    // 四位纪年防劈开：生于 / 一九三八年
    expect(inlineNotes[1]?.querySelector('.ij-sub--r')?.textContent).toBe('生于')
    expect(inlineNotes[1]?.querySelector('.ij-sub--l')?.textContent).toBe('一九三八年')

    const offHtml = buildGujiHtmlFromBookModel(model, { ...fixedDate, inlineJiazhu: false })
    const offDoc = parse(offHtml)
    expect(offHtml).toContain('data-inline-jiazhu="off"')
    expect(offDoc.querySelectorAll('.inline-jiazhu')).toHaveLength(0)
    expect(offDoc.body.textContent).toContain('（生于一八八五年，卒于一九六二年）')
  })

  it('keeps nested spouse parentheses inside one inline annotation', () => {
    const data: PublicationData = {
      title: '族谱',
      subtitle: '',
      focusFamilyId: 'f1',
      people: {
        p1: { id: 'p1', name: '周文渊', gender: 'male' },
        p2: {
          id: 'p2',
          name: '沈静姝',
          gender: 'female',
          birthYear: 1932,
          birthCalendar: 'lunar',
          note: '长房继室（再婚配偶）',
        },
      },
      families: { f1: { id: 'f1', adults: ['p1', 'p2'], children: [] } },
    }
    const doc = parse(buildPublicationGujiHtml(data, fixedDate))
    const notes = [...doc.querySelectorAll('.inline-jiazhu')]
    expect(notes.some(note => note.textContent === '生于农历一九三二年，附记：长房继室（再婚配偶）')).toBe(true)
    const bodyOutsideNotes = [...doc.querySelectorAll('.guji-col--body p')]
      .map(paragraph => {
        const copy = paragraph.cloneNode(true) as Element
        copy.querySelectorAll('.inline-jiazhu').forEach(note => {
          note.remove()
        })
        return copy.textContent ?? ''
      })
      .join('')
    expect(bodyOutsideNotes).not.toContain('）')
  })

  it('treats untrusted option values as defaults instead of inserting them into CSS', () => {
    const options = {
      paper: '</style><script>1</script>',
      style: '" onload="evil',
      font: '";background:url(x)',
      punctStyle: '" onfocus="evil',
    } as unknown as GujiBookOptions
    const html = buildPublicationGujiHtml(publication(), { ...options, ...fixedDate })

    expect(html).toContain('size: A4 landscape')
    expect(html).toContain('--rule: #9c251e')
    expect(html).toContain('data-font-style="fangsong"')
    expect(html).toContain('data-punct-style="zhudian"')
    expect(html).not.toContain('<script')
    expect(html).not.toContain('onload=')
    expect(html).not.toContain('onfocus=')
  })
})
