export type PublicationOpenStage =
  | 'load-start'
  | 'response-received'
  | 'snapshot-applied'
  | 'snapshot-render-start'
  | 'snapshot-render-end'
  | 'layout-start'
  | 'layout-ready'
  | 'layout-render-start'
  | 'layout-render-end'
  | 'first-screen-ready'
  | 'background-init-start'
  | 'background-init-end'
  | 'load-error'

export interface PublicationOpenTiming {
  stage: string
  milliseconds: number
}

function elapsed(
  stamps: Partial<Record<PublicationOpenStage, number>>,
  start: PublicationOpenStage,
  end: PublicationOpenStage,
) {
  const startTime = stamps[start]
  const endTime = stamps[end]
  return startTime === undefined || endTime === undefined ? null : Math.max(0, endTime - startTime)
}

export function createPublicationOpenTimings(
  stamps: Partial<Record<PublicationOpenStage, number>>,
): PublicationOpenTiming[] {
  const definitions: Array<[string, PublicationOpenStage, PublicationOpenStage]> = [
    ['Response + role resolution', 'load-start', 'response-received'],
    ['Snapshot apply + draft restore', 'response-received', 'snapshot-render-start'],
    ['Snapshot render', 'snapshot-render-start', 'snapshot-render-end'],
    ['Layout worker', 'layout-start', 'layout-ready'],
    ['First-screen render', 'layout-ready', 'layout-render-end'],
    ['Total', 'load-start', 'first-screen-ready'],
  ]
  return definitions.flatMap(([stage, start, end]) => {
    const milliseconds = elapsed(stamps, start, end)
    return milliseconds === null ? [] : [{ stage, milliseconds: Number(milliseconds.toFixed(2)) }]
  })
}
