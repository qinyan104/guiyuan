import { describe, expect, it } from 'vitest'
import type { PublicationData } from '../../types/family'
import {
  applyBookStylePreset,
  createDefaultBookExportConfig,
  createDefaultBookTextRules,
  normalizeBookExportConfig,
} from './bookConfig'
import { buildPublicationBookModel, formatBookPersonBiography } from './bookModel'
import { buildMarkdownFromBookModel } from './bookPublicationExport'

const sampleData: PublicationData = {
  revision: 1,
  title: '测试宗谱',
  subtitle: '分卷示例',
  focusFamilyId: 'f1',
  people: {
    p1: {
      id: 'p1',
      name: '张明',
      gender: 'male',
      titleName: '子谦',
      clan: '长房',
      birth: '1920-05-03',
      death: '1998-11-12',
      deceased: true,
      note: '迁居杭州',
    },
    p2: {
      id: 'p2',
      name: '李',
      gender: 'female',
      birth: '1924-01-01',
      deceased: false,
    },
    p3: {
      id: 'p3',
      name: '张华',
      gender: 'male',
      birth: '1950-06-08',
      deceased: false,
    },
  },
  families: {
    f1: {
      id: 'f1',
      adults: ['p1', 'p2'],
      children: ['p3'],
    },
  },
}

describe('bookConfig rules and section composer', () => {
  it('supports modern preset with arabic dates and no male/female suffixes', () => {
    const rules = applyBookStylePreset(createDefaultBookTextRules(), 'modern')
    const model = buildPublicationBookModel(sampleData, { textRules: rules })
    const p1 = model.generations[0].entries[0]

    expect(p1.recordName).toBe('张明')
    expect(p1.lifeClauses.join('，')).toContain('1920年5月3日')
    expect(p1.marriages[0]?.spouseName).toBe('李')
  })

  it('masks living member name and hides birth date in mask-living-name privacy mode', () => {
    const rules = {
      ...createDefaultBookTextRules(),
      maleSuffix: 'none' as const,
      privacyMode: 'mask-living-name' as const,
    }
    const model = buildPublicationBookModel(sampleData, { textRules: rules })
    const p3 = model.generations[1].entries[0]

    expect(p3.name).toBe('张某')
    expect(p3.lifeClauses.join('，')).toContain('生年已隐去')
    expect(p3.lifeClauses.join('，')).not.toContain('一九五〇')
  })

  it('respects clauseOrder in biography formatting', () => {
    const rules = {
      ...createDefaultBookTextRules(),
      clauseOrder: ['life', 'parent', 'identity', 'marriage'] as const,
    }
    const model = buildPublicationBookModel(sampleData, {
      textRules: { ...rules, clauseOrder: [...rules.clauseOrder] },
    })
    const p3 = model.generations[1].entries[0]
    const bio = formatBookPersonBiography(p3, { clauseOrder: [...rules.clauseOrder] })

    expect(bio.indexOf('生于')).toBeGreaterThan(-1)
    expect(bio.indexOf('生于')).toBeLessThan(bio.indexOf('张明公'))
  })

  it('reorders and toggles sections in markdown output', () => {
    const config = createDefaultBookExportConfig()
    const normalized = normalizeBookExportConfig({
      ...config,
      sections: [
        { id: 'cover', enabled: true },
        { id: 'biographies', enabled: true },
        { id: 'lineage', enabled: true },
        { id: 'editorial', enabled: false },
        { id: 'index', enabled: false },
      ],
    })
    const model = buildPublicationBookModel(sampleData, { sections: normalized.sections })
    const md = buildMarkdownFromBookModel(model)

    expect(md).not.toContain('## 凡例')
    expect(md).not.toContain('## 人名索引')
    expect(md.indexOf('## 一世')).toBeGreaterThan(-1)
    expect(md.indexOf('## 一世')).toBeLessThan(md.indexOf('## 世系表'))
  })

  it('applies single-person biography overrides without mutating source data', () => {
    const customText = '张明公，少有大志，迁居西湖畔，兴学重教。'
    const model = buildPublicationBookModel(sampleData, {
      personOverrides: { p1: customText },
    })
    const p1 = model.generations[0].entries[0]

    expect(p1.isOverridden).toBe(true)
    expect(formatBookPersonBiography(p1, { overrides: model.personOverrides })).toBe(customText)
    expect(formatBookPersonBiography(p1, { overrides: model.personOverrides, ignoreOverride: true })).toContain('生于')
    expect(buildMarkdownFromBookModel(model)).toContain('张明公，少有大志，迁居西湖畔，兴学重教')
  })

  it('applies front-matter overrides (title, preface, editorial notes) cleanly', () => {
    const model = buildPublicationBookModel(sampleData, {
      frontMatterOverrides: {
        title: '精修宗谱定本',
        hallName: '敦本堂',
        description: '本族自南宋迁居至此。',
        editorialNotes: ['自定义凡例一', '自定义凡例二'],
      },
    })

    expect(model.title).toBe('精修宗谱定本')
    expect(model.preface?.hallName).toBe('敦本堂')
    expect(model.preface?.description).toBe('本族自南宋迁居至此。')
    expect(model.editorialNotes).toEqual(['自定义凡例一', '自定义凡例二'])
    const md = buildMarkdownFromBookModel(model)
    expect(md).toContain('# 精修宗谱定本')
    expect(md).toContain('自定义凡例一')
  })
})
