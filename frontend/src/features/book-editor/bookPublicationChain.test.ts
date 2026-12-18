import { describe, expect, it } from 'vitest'
import type { PublicationData } from '../../types/family'
import { buildPublicationBookModel } from './bookModel'
import { buildMarkdownFromBookModel } from './bookPublicationExport'
import { buildTypstFromBookModel } from './bookTypstExport'
import { buildWordHtmlFromBookModel } from './bookWordExport'

function fixture(): PublicationData {
  return {
    title: '归源测试谱',
    subtitle: '甲辰修',
    revision: 2,
    focusFamilyId: 'f1',
    people: {
      p1: { id: 'p1', name: '李甲', gender: 'male', titleName: '守诚', birth: '1900', death: '1970', note: '迁居江南' },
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

describe('publication chain snapshots', () => {
  it('snapshots the unified model editorial notes and lineage table rows', () => {
    const model = buildPublicationBookModel(fixture(), { marriedOutMode: 'appendix' })
    expect({ editorialNotes: model.editorialNotes, lineageRows: model.lineageRows }).toMatchSnapshot()
  })

  it('snapshots aligned chapter ordering across Markdown, Typst and Word renderers', () => {
    const model = buildPublicationBookModel(fixture(), { marriedOutMode: 'appendix' })
    const markdownHeadings = buildMarkdownFromBookModel(model)
      .split('\n')
      .filter(line => /^#{1,2} /.test(line))
    const typstHeadings = buildTypstFromBookModel(model, { generatedDate: '2026年12月12日' })
      .split('\n')
      .filter(line => /^= /.test(line))
    const wordHeadings = [
      ...buildWordHtmlFromBookModel(model, { generatedDate: '2026年12月12日' }).matchAll(
        /<h[12][^>]*>([\s\S]*?)<\/h[12]>/g,
      ),
    ].map(match => match[1].replace(/<[^>]+>/g, '').trim())

    expect({ markdownHeadings, typstHeadings, wordHeadings }).toMatchSnapshot()
  })
})
