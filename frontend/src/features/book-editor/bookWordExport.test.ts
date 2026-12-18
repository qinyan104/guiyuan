import { describe, expect, it } from 'vitest'
import type { PublicationData } from '../../types/family'
import { buildPublicationBookModel } from './bookModel'
import { buildPublicationWordHtml, buildWordHtmlFromBookModel } from './bookWordExport'

function publication(): PublicationData {
  return {
    title: '归源测试谱',
    subtitle: '甲辰修',
    revision: 2,
    focusFamilyId: 'f1',
    people: {
      p1: {
        id: 'p1',
        name: '李甲',
        gender: 'male',
        titleName: '守诚',
        birth: '1900',
        death: '1970',
        note: '迁居<江南>',
      },
      p2: { id: 'p2', name: '王', gender: 'female' },
      p3: { id: 'p3', name: '李乙', gender: 'male', birth: '1920-01-02' },
      p4: { id: 'p4', name: '李丙', gender: 'female' },
      p5: { id: 'p5', name: '陈外', gender: 'male' },
      p6: { id: 'p6', name: '陈孙', gender: 'male' },
    },
    families: {
      f1: { id: 'f1', adults: ['p1', 'p2'], children: ['p3', 'p4'] },
      f2: { id: 'f2', adults: ['p5', 'p4'], children: ['p6'], branchMode: 'married-out' },
    },
    info: {
      description: '本谱记述李氏族系。',
      hallName: '敦本堂',
      ancestralOrigin: '陇西',
      familyMotto: '诗书传家',
      revisionNotes: '据旧谱校订',
    },
  }
}

describe('bookWordExport', () => {
  it('builds a Word-compatible document with preface, editorial notes, lineage table, biographies and index', () => {
    const html = buildPublicationWordHtml(publication(), {
      marriedOutMode: 'appendix',
      generatedDate: '2026年12月12日',
    })

    expect(html).toContain('xmlns:w="urn:schemas-microsoft-com:office:word"')
    expect(html).toContain('<title>归源测试谱</title>')
    expect(html).toContain('<h1>归源测试谱</h1>')
    expect(html).toContain('<h2>谱序与家训</h2>')
    expect(html).toContain('编修日期：2026年12月12日')
    expect(html).toContain('<h2>凡例</h2>')
    expect(html).toContain('主世系只录本宗（含招婿支），外嫁后裔另列《外嫁支录》。')
    expect(html).toContain('<h2>世系表</h2>')
    expect(html).toContain('<th>世次</th><th>姓名</th><th>支系</th><th>承系</th><th>配偶</th><th>子女</th>')
    expect(html).toContain('<td>李甲</td>')
    expect(html).toContain('迁居&lt;江南&gt;')
    expect(html).toContain('<h2>一世</h2>')
    expect(html).toContain('<h2>外嫁支录</h2>')
    expect(html).toContain('外嫁支 · 三世')
    expect(html).toContain('<h2>人名索引</h2>')
    expect(html).toContain('<li>李甲（一世）</li>')
    expect(html).not.toContain('<script>')
  })

  it('omits the index when requested and keeps unsafe names escaped', () => {
    const data = publication()
    data.title = '<script>alert(1)</script>'
    data.people.p1.name = '<b>甲</b>'
    const model = buildPublicationBookModel(data)
    const html = buildWordHtmlFromBookModel(model, { includeIndex: false })

    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
    expect(html).toContain('&lt;b&gt;甲&lt;/b&gt;')
    expect(html).not.toContain('<script>')
    expect(html).not.toContain('<h2>人名索引</h2>')
    expect(html).not.toContain('<ul class="index-list">')
  })
})
