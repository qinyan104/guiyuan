import { describe, expect, it } from 'vitest'
import { buildPublicationModernPreviewHtml } from './bookModernHtmlPreview'
import type { PublicationData } from '../../types/family'

function createSamplePublication(): PublicationData {
  return {
    title: '张氏现代家谱 <测试>',
    subtitle: '续修卷一',
    focusFamilyId: 'f1',
    info: {
      hallName: '敬本堂',
      ancestralOrigin: '安徽合肥',
      familyMotto: '勤俭持家，厚德载物',
      description: '本谱记录张氏现代世系。',
      revisionNotes: '2026年春季核校。',
    },
    people: {
      p1: {
        id: 'p1',
        name: '张大明',
        gender: 'male',
        birth: '1930-02-01',
        death: '2005-08-12',
        deceased: true,
        titleName: '明公',
        clan: '东房',
        note: '第一代始祖',
      },
      p2: {
        id: 'p2',
        name: '李梅',
        gender: 'female',
        birth: '1932-05-06',
        death: '2010-11-20',
        deceased: true,
        note: '',
      },
      p3: {
        id: 'p3',
        name: '张建国',
        gender: 'male',
        birth: '1958-09-01',
        death: '',
        deceased: false,
        note: '长子',
      },
      p4: {
        id: 'p4',
        name: '王芳',
        gender: 'female',
        birth: '1960-04-12',
        death: '',
        deceased: false,
        note: '',
      },
      p5: {
        id: 'p5',
        name: '张敏',
        gender: 'female',
        birth: '1986-07-22',
        death: '',
        deceased: false,
        note: '长女',
      },
    },
    families: {
      f1: { id: 'f1', adults: ['p1', 'p2'], children: ['p3'] },
      f2: { id: 'f2', adults: ['p3', 'p4'], children: ['p5'] },
    },
  }
}

describe('bookModernHtmlPreview', () => {
  it('renders cover, preface, biographies, index, and escapes HTML in titles', () => {
    const html = buildPublicationModernPreviewHtml(createSamplePublication(), {
      paper: 'a4',
      includeIndex: true,
      generatedDate: '2026年12月27日',
    })

    expect(html.toLowerCase()).toContain('<!doctype html>')
    expect(html).toContain('张氏现代家谱 &lt;测试&gt;')
    expect(html).not.toContain('张氏现代家谱 <测试>')
    expect(html).toContain('敬本堂')
    expect(html).toContain('安徽合肥')
    expect(html).toContain('勤俭持家，厚德载物')
    expect(html).toContain('张大明')
    expect(html).toContain('张建国')
    expect(html).toContain('张敏')
    expect(html).toContain('2026年12月27日')
    expect(html).toContain('@page { size: A4 portrait; margin: 0; }')
    expect(html).not.toContain('<script')
  })

  it('supports B5 paper, ink accent, and omitting index section', () => {
    const html = buildPublicationModernPreviewHtml(createSamplePublication(), {
      paper: 'b5',
      accent: 'ink',
      includeIndex: false,
      fontSizePt: 10,
    })

    expect(html).toContain('@page { size: B5 portrait; margin: 0; }')
    expect(html).toContain('#24231f')
    expect(html).not.toContain('class="index-grid"')
  })
})
