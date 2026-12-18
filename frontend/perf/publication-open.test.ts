import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { defaultSettings } from '../src/data/sampleFamily'
import { buildPublicationBookModel } from '../src/features/book-editor/bookModel'
import { layoutPublication } from '../src/lib/layout'
import type { PublicationData, PublicationSettings } from '../src/types/family'

function makePublication(peopleCount: number): PublicationData {
  const people: PublicationData['people'] = {}
  const families: PublicationData['families'] = {}

  for (let index = 0; index < peopleCount; index += 1) {
    people[`p${index}`] = {
      id: `p${index}`,
      name: `Person ${index}`,
      gender: index % 2 === 0 ? 'male' : 'female',
    }
  }

  for (let index = 0; index < peopleCount - 1; index += 1) {
    families[`f${index}`] = {
      id: `f${index}`,
      adults: [`p${index}`],
      children: [`p${index + 1}`],
    }
  }

  return {
    title: `Performance ${peopleCount}`,
    subtitle: '',
    focusFamilyId: 'f0',
    people,
    families,
  }
}

function loadWidePublication(filename: string, peopleCount: number): {
  publication: PublicationData
  settings: PublicationSettings
} {
  const samplePath = resolve(process.cwd(), '../samples', filename)
  if (existsSync(samplePath)) {
    const sample = JSON.parse(readFileSync(samplePath, 'utf8')) as {
      publication: PublicationData
      settings?: Partial<PublicationSettings>
    }
    return { publication: sample.publication, settings: { ...defaultSettings, ...sample.settings } }
  }
  const publication = makePublication(peopleCount)
  publication.families = {}
  for (let index = 0; index < Math.ceil((peopleCount - 1) / 3); index += 1) {
    publication.families[`f${index}`] = {
      id: `f${index}`,
      adults: [`p${index}`],
      children: [1, 2, 3].map(offset => `p${index * 3 + offset}`).filter(id => publication.people[id]),
    }
  }
  return { publication, settings: { ...defaultSettings, showCard: false } }
}

function measureBestOfThree(action: () => void): number {
  action() // JIT and module warmup are outside the regression measurement.
  let fastest = Number.POSITIVE_INFINITY
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const start = performance.now()
    action()
    fastest = Math.min(fastest, performance.now() - start)
  }
  return fastest
}

function elapsedMillis(start: number): number {
  return Math.round((performance.now() - start) * 100) / 100
}

describe('publication open performance probe', () => {
  it('keeps wide real publication layout and book construction within the regression budget', () => {
    for (const [filename, peopleCount, maxLayoutMs, maxBookMs] of [
      ['performance-test-500-persons.json', 500, 80, 80],
      ['性能测试 - 2000人.json', 2000, 80, 80],
      ['synthetic-wide.json', 5000, 240, 160],
    ] as const) {
      const { publication, settings } = loadWidePublication(filename, peopleCount)
      expect(Object.keys(publication.people)).toHaveLength(peopleCount)
      const layoutMs = measureBestOfThree(() => { layoutPublication(publication, settings) })
      const bookMs = measureBestOfThree(() => { buildPublicationBookModel(publication) })
      console.info(`${peopleCount} people: layoutPublication ${layoutMs.toFixed(2)}ms; buildPublicationBookModel ${bookMs.toFixed(2)}ms`)
      expect(layoutMs).toBeLessThan(maxLayoutMs)
      expect(bookMs).toBeLessThan(maxBookMs)
    }

    if (process.env.PERF_LARGE === '1') {
      for (const peopleCount of [10000]) {
        const { publication } = loadWidePublication('synthetic-wide.json', peopleCount)
        const bookMs = measureBestOfThree(() => { buildPublicationBookModel(publication) })
        console.info(`${peopleCount} people: buildPublicationBookModel ${bookMs.toFixed(2)}ms`)
        expect(bookMs).toBeLessThan(260)
      }
    }
  })

  it('bounds card texture cache size across a 5000-person viewport sweep', async () => {
    const { CardTextureCache } = await import('../src/features/canvas/cardTextureCache')
    const cache = new CardTextureCache(1024)
    for (let index = 0; index < 5000; index += 1) {
      cache.set(`p${index}`, 'sig', {
        personId: `p${index}`,
        image: {} as HTMLImageElement,
        x: 0,
        y: 0,
        width: 10,
        height: 10,
      })
    }
    expect(cache.size).toBeLessThanOrEqual(1024)
    expect(cache.get('p0', 'sig')).toBeUndefined()
    expect(cache.get('p4999', 'sig')?.personId).toBe('p4999')
  })

  it('reports frontend stages without imposing machine-specific thresholds', () => {
    const configuredSize = Number(process.env.PERF_PEOPLE ?? 1000)
    expect(configuredSize).toBeGreaterThanOrEqual(2)

    const publication = makePublication(configuredSize)
    const payloadBytes = new TextEncoder().encode(JSON.stringify(publication)).byteLength

    layoutPublication(publication, defaultSettings)
    const timings: Array<{ stage: string; ms: number; details: string }> = []

    let start = performance.now()
    const layout = layoutPublication(publication, defaultSettings)
    timings.push({
      stage: 'layoutPublication',
      ms: elapsedMillis(start),
      details: `cards=${layout.cards.length} lines=${layout.lines.length}`,
    })

    start = performance.now()
    const parsed = JSON.parse(JSON.stringify(publication)) as PublicationData
    timings.push({
      stage: 'JSON parse/clone',
      ms: elapsedMillis(start),
      details: `bytes=${payloadBytes}`,
    })

    console.table(timings)
    expect(parsed.people).toHaveProperty('p0')
    expect(layout.cards.length).toBeGreaterThan(0)
  })
})
