import { layoutPublication } from './layout'
import type { PublicationData, PublicationSettings } from '../types/family'

type PublicationLayout = ReturnType<typeof layoutPublication>

export interface LayoutWorkerClient {
  calculate(publication: PublicationData, settings: PublicationSettings): Promise<PublicationLayout>
  cancel(): void
}

export function createLayoutWorkerClient(): LayoutWorkerClient {
  let activeWorker: Worker | null = null
  let rejectActive: ((reason: Error) => void) | null = null

  function detachWorker(worker: Worker): void {
    worker.onmessage = null
    worker.onerror = null
    worker.terminate()
    if (activeWorker === worker) activeWorker = null
  }

  function cancel(): void {
    const worker = activeWorker
    const reject = rejectActive
    rejectActive = null
    if (worker) detachWorker(worker)
    if (reject) {
      const error = new Error('Layout calculation cancelled')
      error.name = 'AbortError'
      reject(error)
    }
  }

  function calculate(publication: PublicationData, settings: PublicationSettings): Promise<PublicationLayout> {
    if (typeof Worker === 'undefined') return Promise.resolve(layoutPublication(publication, settings))

    cancel()
    const worker = new Worker(new URL('../workers/publicationLayout.worker.ts', import.meta.url), { type: 'module' })
    activeWorker = worker

    return new Promise((resolve, reject) => {
      rejectActive = reject
      worker.onmessage = (event: MessageEvent<PublicationLayout>) => {
        if (activeWorker !== worker) return
        rejectActive = null
        detachWorker(worker)
        resolve(event.data)
      }
      worker.onerror = () => {
        if (activeWorker !== worker) return
        rejectActive = null
        detachWorker(worker)
        resolve(layoutPublication(publication, settings))
      }
      worker.postMessage({ publication, settings })
    })
  }

  return { calculate, cancel }
}
