import { beforeEach, describe, expect, it } from 'vitest'
import { loadCanvasViewport, saveCanvasViewport } from './viewportMemory'

beforeEach(() => {
  localStorage.clear()
})

describe('canvas viewportMemory', () => {
  it('saves and restores zoom and pan per publication id', () => {
    saveCanvasViewport(101, { zoom: 0.82, panX: -120.5, panY: 64.25 })
    saveCanvasViewport(202, { zoom: 0.55, panX: 30, panY: -10 })

    expect(loadCanvasViewport(101)).toEqual({ zoom: 0.82, panX: -120.5, panY: 64.25 })
    expect(loadCanvasViewport(202)).toEqual({ zoom: 0.55, panX: 30, panY: -10 })
    expect(loadCanvasViewport(999)).toBeNull()
  })

  it('rejects out-of-range zoom or malformed storage payloads', () => {
    saveCanvasViewport(101, { zoom: 5, panX: 0, panY: 0 })
    expect(loadCanvasViewport(101)).toBeNull()

    localStorage.setItem('guiyuan:canvas-viewport:101', 'not-json')
    expect(loadCanvasViewport(101)).toBeNull()

    localStorage.setItem('guiyuan:canvas-viewport:101', JSON.stringify({ zoom: 0.01, panX: 0, panY: 0 }))
    expect(loadCanvasViewport(101)).toBeNull()
  })
})
