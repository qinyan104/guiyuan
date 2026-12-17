import { layoutPublication } from './layout'
import type { PublicationData, PublicationSettings } from '../types/family'

type PublicationLayout = ReturnType<typeof layoutPublication>

export interface LayoutWorkerClient {
  calculate(publication: PublicationData, settings: PublicationSettings): Promise<PublicationLayout>
  cancel(): void
}

export function createLayoutWorkerClient(): LayoutWorkerClient {
  let activeWorker: Worker | null = null

  function cancel(): void {
    activeWorker?.terminate()
    activeWorker = null
  }

  function calculate(publication: PublicationData, settings: PublicationSettings): Promise<PublicationLayout> {
    if (typeof Worker === 'undefined') return Promise.resolve(layoutPublication(publication, settings))

    cancel()
    const worker = new Worker(new URL('../workers/publicationLayout.worker.ts', import.meta.url), { type: 'module' })
    activeWorker = worker

    return new Promise(resolve => {
      worker.onmessage = (event: MessageEvent<PublicationLayout>) => {
        worker.terminate()
        if (activeWorker === worker) activeWorker = null
        resolve(event.data)
      }
      worker.onerror = () => {
        worker.terminate()
        if (activeWorker === worker) activeWorker = null
        resolve(layoutPublication(publication, settings))
      }
      worker.postMessage({ publication, settings })
    })
  }

  return { calculate, cancel }
}
