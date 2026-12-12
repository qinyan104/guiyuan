import { describe, expect, it, vi } from 'vitest'
import type { PublicationData } from '../../types/family'
import {
  buildGujiHtmlFromBookModel,
  buildPublicationGujiHtml,
  escapeGujiHtml,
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

describe('escapeGujiHtml', () => {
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
})

describe('buildPublicationGujiHtml', () => {
  it('includes a double-framed cover, preface, generation volumes and annotated biographies', () => {
    const html = buildPublicationGujiHtml(publication(), fixedDate)
    const doc = parse(html)

    expect(html).toContain('<!doctype html>')
    expect(doc.documentElement.lang).toBe('zh-CN')
    expect(doc.title).toBe('归源族谱 · 古籍竖排')
    expect(html).toContain('writing-mode: vertical-rl')
    expect(html).toContain('text-orientation: mixed')
    expect(html).toContain(
      '"Songti SC", "STSong", "Noto Serif CJK SC", "Source Han Serif SC", "FangSong", "SimSun", serif',
    )
    expect(html).toContain('border: 2.5px solid var(--rule)')
    expect(html).toContain('padding: 3px')
    expect(html).toContain('border: 1px solid var(--rule)')
    expect(html).toContain('border-left: 0.75px solid var(--rule)')
    expect(doc.querySelector('h1')?.textContent).toBe('归源族谱')
    expect(doc.querySelector('.cover-subtitle')?.textContent).toBe('长房续修')
    expect(doc.querySelector('.cover-seal')?.textContent).toBe('敦本堂')
    expect(doc.querySelector('.cover-date')?.textContent).toContain('修订版本：7')
    expect(doc.querySelector('.cover-date')?.textContent).toContain('编修日期：2026年12月12日')
    expect([...doc.querySelectorAll('h2')].map(node => node.textContent)).toEqual([
      '谱序',
      '一世',
      '二世',
      '三世',
      '其他人物',
    ])
    const preface = doc.querySelector('[aria-label="谱序书叶"]')?.textContent
    expect(preface).toContain('本支自甲公始，历代传承。')
    expect(preface).toContain('堂号：敦本堂')
    expect(preface).toContain('原籍：江南')
    expect(preface).toContain('家训：慎终追远')
    expect(preface).toContain('修订说明：据旧谱校订')
    expect(doc.querySelector('[aria-label="一世书叶"] .person-entry')?.textContent).toContain(
      '甲公，字（号）守诚，系长房，生于一九〇〇年，配李氏，生子女二：嗣长子乙、养次女丙。',
    )
    expect(doc.querySelector('.guji-column--note')?.textContent).toBe('〔附记：迁居江南〕')
    expect(html).toContain('font-size: 0.74em')
    expect(doc.querySelectorAll('.banxin')).toHaveLength(doc.querySelectorAll('.book-leaf').length)
    expect(doc.querySelectorAll('.fish-tail')).toHaveLength(doc.querySelectorAll('.book-leaf').length)
  })

  it('uses the requested palettes and switches only print backgrounds to white', () => {
    const red = buildPublicationGujiHtml(publication(), fixedDate)
    const black = buildPublicationGujiHtml(publication(), { ...fixedDate, style: 'wusilan' })

    for (const color of ['#9e2a22', '#1f1c18', '#4a433b']) expect(red).toContain(color)
    for (const color of ['#221f1c', '#1a1815', '#4b4742']) expect(black).toContain(color)
    expect(black).not.toContain('#9e2a22')
    expect(red).toContain('--paper: #f7f1e3')
    expect(red).toContain('@media print')
    expect(red).toContain('--paper: #ffffff')
    expect(red).toContain('print-color-adjust: exact')
    expect(red).toContain('-webkit-print-color-adjust: exact')
  })

  it('scales the leaf down for narrow screens and restores full size when printed', () => {
    const html = buildPublicationGujiHtml(publication(), fixedDate)

    expect(html).toContain('--leaf-zoom: 1')
    expect(html).toContain('zoom: var(--leaf-zoom)')
    for (const [query, zoom] of [
      ['@media screen and (max-width: 1140px)', '0.72'],
      ['@media screen and (max-width: 820px)', '0.48'],
      ['@media screen and (max-width: 560px)', '0.33'],
    ]) {
      expect(html).toContain(`${query} { :root { --leaf-zoom: ${zoom}; } }`)
    }
    expect(html).toContain(':root { --paper: #ffffff; --leaf-zoom: 1; }')
  })

  it.each([
    ['a4', 'A4'],
    ['b5', 'B5'],
  ] as const)('sets %s landscape and explicit page breaks with 12mm margins', (paper, expected) => {
    const html = buildPublicationGujiHtml(publication(), { ...fixedDate, paper })

    expect(html).toContain(`@page { size: ${expected} landscape; margin: 12mm; }`)
    expect(html).toContain('break-before: page')
    expect(html).toContain('.book-leaf:first-child { break-before: auto; }')
    expect(html).toContain('.person-entry { break-inside: avoid; }')
  })

  it('removes every fish-tail SVG when disabled while retaining the volume spine', () => {
    const doc = parse(buildPublicationGujiHtml(publication(), { ...fixedDate, showFishTail: false }))

    expect(doc.querySelector('svg')).toBeNull()
    expect(doc.querySelector('.banxin-title')?.textContent).toBe('归源族谱')
    expect(doc.querySelector('[aria-label="二世书叶"] .banxin')?.textContent).toContain('二世')
  })

  it('renders complex relationships from the same unmodified model', () => {
    const data = publication()
    const model = buildPublicationBookModel(data)
    const before = JSON.stringify(model)
    const html = buildGujiHtmlFromBookModel(model, fixedDate)
    const doc = parse(html)
    const text = doc.body.textContent || ''

    expect(html).toBe(buildPublicationGujiHtml(data, fixedDate))
    expect(text).toContain('生子女二：嗣长子乙、养次女丙')
    expect(text).toContain('生子一：长子外孙（外嫁支）')
    expect(text).toContain('生子一：兼祧长子乙')
    expect(text).toContain('〔另系归属：又系生父名下（兼祧）。〕')
    expect(text).toContain('〔附记：承继两房〕')
    expect(text).toContain('游子，世次不详。')
    for (const entry of [...model.generations.flatMap(section => section.entries), ...model.otherEntries]) {
      expect([...doc.querySelectorAll('h3')].map(node => node.textContent)).toContain(entry.name)
    }
    expect(JSON.stringify(model)).toBe(before)
  })

  it('never interprets malicious text in metadata, people, notes, volume labels or the date as markup', () => {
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
    expect(doc.querySelector('.person-entry')?.textContent).toContain(raw)
    expect(doc.querySelector('h2')?.textContent).toBe('谱序')
    expect([...doc.querySelectorAll('h2')].some(node => node.textContent === raw)).toBe(true)
    expect(doc.querySelector('.cover-date')?.textContent).toContain(raw)
    for (const element of doc.querySelectorAll('*')) {
      expect([...element.attributes].some(attribute => /^on/i.test(attribute.name))).toBe(false)
    }
    for (const element of doc.querySelectorAll('*')) {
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
    expect(doc.querySelector('.cover-seal')).toBeNull()
    expect(doc.querySelector('[aria-label="一世书叶"]')).not.toBeNull()
  })

  it.each(['a4', 'b5'] as const)('continues very long notes across bounded %s leaves without losing text', paper => {
    const data = publication()
    const note = '长附记𠮷，传承不断。'.repeat(250)
    data.people.p1.note = note
    const doc = parse(buildPublicationGujiHtml(data, { ...fixedDate, paper }))
    const noteText = [...doc.querySelectorAll('.guji-column--note')].map(node => node.textContent).join('')
    const generationLeaves = doc.querySelectorAll('[aria-label="一世书叶"]')

    expect(generationLeaves.length).toBeGreaterThan(1)
    expect(noteText).toContain(`〔附记：${note}〕`)
    for (const leaf of generationLeaves) {
      expect(leaf.querySelectorAll('.guji-column').length).toBeLessThanOrEqual(paper === 'a4' ? 28 : 22)
    }
    expect(doc.querySelectorAll('h3').length).toBeGreaterThan(8)
  })

  it('keeps short biographies together and packs many entries into multiple leaves', () => {
    const data = publication()
    data.families.f1.children = Array.from({ length: 90 }, (_, index) => `child${index}`)
    for (const id of data.families.f1.children)
      data.people[id] = { id, name: id, gender: 'unknown', note: '完整短附记' }
    const doc = parse(buildPublicationGujiHtml(data, fixedDate))

    expect(doc.querySelectorAll('[aria-label="二世书叶"]').length).toBeGreaterThan(2)
    for (const id of data.families.f1.children) {
      const heading = [...doc.querySelectorAll('h3')].find(node => node.textContent === id)
      expect(heading?.parentElement?.textContent).toBe(`${id}${id}。〔附记：完整短附记〕`)
    }
  })

  it('never starts a column with closing punctuation and never exceeds one line', () => {
    const data = publication()
    data.people.p1.birth = '一九〇〇年'
    data.people.p1.death = '一九七〇年'
    data.people.p1.note = '长附记，句读测试。'.repeat(6)
    const doc = parse(buildPublicationGujiHtml(data, fixedDate))
    const texts = [...doc.querySelectorAll('.guji-column')].map(node => node.textContent ?? '')

    expect(texts.length).toBeGreaterThan(6)
    for (const text of texts) {
      expect('。，、；：）」』〕】》…—·%,.;:!?)]}'.includes(text.charAt(0))).toBe(false)
    }
    expect(texts.join('')).toContain('〔附记：长附记，句读测试。')
  })

  it('uses a local Chinese date by default', () => {
    vi.useFakeTimers()
    try {
      vi.setSystemTime(new Date(2027, 0, 2, 12))
      expect(buildPublicationGujiHtml(publication())).toContain('编修日期：2027年1月2日')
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

  it('treats untrusted option values as defaults instead of inserting them into CSS', () => {
    const options = { paper: '</style><script>1</script>', style: '" onload="evil' } as unknown as GujiBookOptions
    const html = buildPublicationGujiHtml(publication(), { ...options, ...fixedDate })

    expect(html).toContain('size: A4 landscape')
    expect(html).toContain('--rule: #9e2a22')
    expect(html).not.toContain('<script')
    expect(html).not.toContain('onload=')
  })
})
