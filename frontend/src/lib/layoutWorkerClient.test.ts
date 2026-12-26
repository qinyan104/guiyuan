import { afterEach, describe, expect, it, vi } from 'vitest'
import { defaultSettings, samplePublication } from '../data/sampleFamily'
import { layoutPublication } from './layout'
import { createLayoutWorkerClient } from './layoutWorkerClient'

class MockWorker {
  static instances: MockWorker[] = []
  static postMessageError: Error | null = null
  onmessage: ((event: MessageEvent) => void) | null = null
  onerror: ((event: ErrorEvent) => void) | null = null
  terminate = vi.fn()
  postMessage = vi.fn(() => {
    if (MockWorker.postMessageError) throw MockWorker.postMessageError
  })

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

class ThrowingWorker {
  constructor() {
    throw new Error('worker script unavailable')
  }
}

describe('createLayoutWorkerClient', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    MockWorker.instances = []
    MockWorker.postMessageError = null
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

  it('falls back to the main thread when the Worker constructor throws', async () => {
    vi.stubGlobal('Worker', ThrowingWorker)
    const client = createLayoutWorkerClient()
    const expected = layoutPublication(samplePublication, defaultSettings)

    await expect(client.calculate(samplePublication, defaultSettings)).resolves.toEqual(expected)
  })

  it('terminates the worker and falls back to the main thread when postMessage throws', async () => {
    vi.stubGlobal('Worker', MockWorker)
    MockWorker.postMessageError = new Error('DataCloneError')
    const client = createLayoutWorkerClient()
    const expected = layoutPublication(samplePublication, defaultSettings)

    await expect(client.calculate(samplePublication, defaultSettings)).resolves.toEqual(expected)

    const worker = MockWorker.instances[0]
    expect(worker.terminate).toHaveBeenCalledTimes(1)
    expect(worker.onmessage).toBeNull()
    expect(worker.onerror).toBeNull()
  })
})
