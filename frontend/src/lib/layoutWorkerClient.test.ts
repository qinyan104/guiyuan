import { afterEach, describe, expect, it, vi } from 'vitest'
import { createLayoutWorkerClient } from './layoutWorkerClient'

class MockWorker {
  static instances: MockWorker[] = []
  onmessage: ((event: MessageEvent) => void) | null = null
  onerror: ((event: ErrorEvent) => void) | null = null
  terminate = vi.fn()
  postMessage = vi.fn()

  constructor() {
    MockWorker.instances.push(this)
  }

  sendMessage(data: unknown) {
    this.onmessage?.({ data } as MessageEvent)
  }

  sendError() {
    this.onerror?.({} as ErrorEvent)
  }
}

describe('createLayoutWorkerClient', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    MockWorker.instances = []
  })

  it('rejects promptly on cancellation and ignores late worker events', async () => {
    vi.stubGlobal('Worker', MockWorker)
    const client = createLayoutWorkerClient()
    const pending = client.calculate({} as never, {} as never)
    const worker = MockWorker.instances[0]

    client.cancel()
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    expect(worker.terminate).toHaveBeenCalledTimes(1)
    expect(worker.onmessage).toBeNull()
    expect(worker.onerror).toBeNull()

    worker.sendMessage({ ignored: true })
    worker.sendError()
    expect(worker.terminate).toHaveBeenCalledTimes(1)
  })

  it('resolves with a normal worker message', async () => {
    vi.stubGlobal('Worker', MockWorker)
    const client = createLayoutWorkerClient()
    const result = { people: [] }
    const pending = client.calculate({} as never, {} as never)

    MockWorker.instances[0].sendMessage(result)

    await expect(pending).resolves.toBe(result)
  })
})
