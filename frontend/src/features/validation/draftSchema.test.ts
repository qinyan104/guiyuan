import { describe, expect, it } from 'vitest'

import { blankPublication, defaultSettings, samplePublication } from '../../data/sampleFamily'
import type { BuiltinSampleRecord } from '../../data/builtinDynastySamples'
import { builtinSamples } from '../../data/builtinDynastySamples'
import { normalizePublicationData, normalizeSettings, validatePublicationData, validateSettings } from './draftSchema'

describe('validatePublicationData', () => {
  it('accepts the bundled sample publication', () => {
    expect(validatePublicationData(samplePublication)).toEqual([])
  })

  it('accepts the bundled blank publication', () => {
    expect(validatePublicationData(blankPublication)).toEqual([])
  })

  it('accepts every bundled dynasty sample publication', () => {
    const samples = (
      Array.isArray(builtinSamples) ? builtinSamples : Object.values(builtinSamples ?? {})
    ) as BuiltinSampleRecord[]

    expect(samples.length).toBeGreaterThan(0)

    for (const sample of samples) {
      expect(validatePublicationData(sample.publication)).toEqual([])
    }
  })

  it('rejects a focus family that does not exist', () => {
    const brokenPublication = {
      ...samplePublication,
      focusFamilyId: 'missing-family',
    }

    expect(validatePublicationData(brokenPublication)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'missing-focus-family',
          path: 'focusFamilyId',
        }),
      ]),
    )
  })

  it('rejects a family that references a missing person', () => {
    const brokenPublication = {
      ...samplePublication,
      families: {
        ...samplePublication.families,
        f1: {
          ...samplePublication.families.f1,
          children: [...samplePublication.families.f1.children, 'missing-person'],
        },
      },
    }

    expect(validatePublicationData(brokenPublication)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'missing-person-reference',
          path: `families.f1.children[${samplePublication.families.f1.children.length}]`,
        }),
      ]),
    )
  })

  it('rejects an empty title', () => {
    const broken = { ...samplePublication, title: '   ' }
    expect(validatePublicationData(broken)).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'invalid-root', path: 'title' })]),
    )
  })

  it('accepts an empty subtitle from GEDCOM imports and the new-publication form', () => {
    expect(validatePublicationData({ ...samplePublication, subtitle: '' })).toEqual([])
  })

  it.each([undefined, null, 123])('rejects a non-string subtitle: %s', subtitle => {
    const broken = { ...samplePublication, subtitle }
    expect(validatePublicationData(broken)).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'invalid-root', path: 'subtitle' })]),
    )
  })
})

describe('validateSettings', () => {
  it('accepts the default settings', () => {
    expect(validateSettings(defaultSettings)).toEqual([])
  })

  it('rejects a negative cardWidth', () => {
    const bad = { ...defaultSettings, cardWidth: -10 }
    expect(validateSettings(bad)).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'invalid-settings', path: 'settings.cardWidth' })]),
    )
  })

  it('rejects a zoom below minimum', () => {
    const bad = { ...defaultSettings, zoom: 0.05 }
    expect(validateSettings(bad)).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'invalid-settings', path: 'settings.zoom' })]),
    )
  })

  it('rejects a zoom above maximum', () => {
    const bad = { ...defaultSettings, zoom: 2.0 }
    expect(validateSettings(bad)).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'invalid-settings', path: 'settings.zoom' })]),
    )
  })

  it('rejects Infinity values', () => {
    const bad = { ...defaultSettings, paddingX: Infinity }
    expect(validateSettings(bad)).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'invalid-settings', path: 'settings.paddingX' })]),
    )
  })

  it('rejects an empty compact color value', () => {
    const bad = { ...defaultSettings, compactNameColor: '' }
    expect(validateSettings(bad)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: 'invalid-settings', path: 'settings.compactNameColor' }),
      ]),
    )
  })
})

describe('normalizeSettings', () => {
  it('clamps out-of-range values back to valid bounds', () => {
    const raw = { ...defaultSettings, zoom: 0.01, cardWidth: 999, compactNameSize: 99, paddingY: -50 }
    const result = normalizeSettings(raw)

    expect(result.zoom).toBe(0.1)
    expect(result.cardWidth).toBe(176)
    expect(result.compactNameSize).toBe(36)
    expect(result.paddingY).toBe(48)
  })

  it('leaves valid values untouched', () => {
    const result = normalizeSettings(defaultSettings)
    expect(result.cardWidth).toBe(defaultSettings.cardWidth)
    expect(result.generationGap).toBe(defaultSettings.generationGap)
    expect(result.siblingGap).toBe(defaultSettings.siblingGap)
    expect(result.zoom).toBe(defaultSettings.zoom)
    expect(result.fontScale).toBe(defaultSettings.fontScale)
    expect(result.compactNameSize).toBe(defaultSettings.compactNameSize)
    expect(result.paddingX).toBe(defaultSettings.paddingX)
    expect(result.paddingY).toBe(defaultSettings.paddingY)
  })
})

describe('VIEWER redacted null fields', () => {
  it('accepts and normalizes null redacted fields from VIEWER responses', () => {
    const redacted = {
      title: '测试家谱',
      subtitle: '支系',
      focusFamilyId: 'f1',
      people: {
        p1: {
          id: 'p1',
          name: '张三',
          gender: 'male',
          birth: null,
          death: null,
          age: null,
          note: null,
          birthYear: null,
          deathYear: null,
          birthCalendar: null,
          deathCalendar: null,
          deceased: false,
        },
      },
      families: {
        f1: { id: 'f1', adults: ['p1'], children: [] },
      },
    }

    expect(validatePublicationData(redacted)).toEqual([])

    const normalized = normalizePublicationData(redacted as unknown as Parameters<typeof normalizePublicationData>[0])
    expect(normalized.people.p1.birth).toBe('')
    expect(normalized.people.p1.death).toBe('')
    expect(normalized.people.p1.age).toBe('')
    expect(normalized.people.p1.note).toBe('')
    expect(normalized.people.p1.birthYear).toBeUndefined()
    expect(normalized.people.p1.birthCalendar).toBeUndefined()
  })
})
