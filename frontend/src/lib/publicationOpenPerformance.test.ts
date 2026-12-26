import { describe, expect, it } from 'vitest'
import { createPublicationOpenTimings } from './publicationOpenPerformance'

describe('createPublicationOpenTimings', () => {
  it('returns readable stage durations without including names or payload data', () => {
    expect(
      createPublicationOpenTimings({
        'load-start': 10,
        'response-received': 30,
        'snapshot-render-start': 45,
        'snapshot-render-end': 50,
        'layout-start': 50,
        'layout-ready': 90,
        'layout-render-end': 110,
        'first-screen-ready': 115,
      }),
    ).toEqual([
      { stage: 'Response + role resolution', milliseconds: 20 },
      { stage: 'Snapshot apply + draft restore', milliseconds: 15 },
      { stage: 'Snapshot render', milliseconds: 5 },
      { stage: 'Layout worker', milliseconds: 40 },
      { stage: 'First-screen render', milliseconds: 20 },
      { stage: 'Total', milliseconds: 105 },
    ])
  })
})
