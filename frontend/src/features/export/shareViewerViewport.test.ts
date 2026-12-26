import { describe, expect, it } from 'vitest'
import { setupInteraction } from '../../../share-viewer/viewport'

describe('share-viewer viewport interaction', () => {
  it('does not produce NaN pan or zoom when initialized in a zero-sized container', () => {
    document.body.innerHTML = ''
    const zoomInBtn = document.createElement('button')
    zoomInBtn.id = 'zoom-in-btn'
    document.body.appendChild(zoomInBtn)

    const viewport = document.createElement('div')
    const camera = document.createElement('div')
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    svg.setAttribute('viewBox', '0 0 800 600')
    camera.appendChild(svg)
    viewport.appendChild(camera)
    document.body.appendChild(viewport)

    Object.defineProperty(viewport, 'clientWidth', { value: 0, configurable: true })
    Object.defineProperty(viewport, 'clientHeight', { value: 0, configurable: true })

    setupInteraction(viewport, camera)
    zoomInBtn.click()

    expect(camera.style.transform).not.toContain('NaN')
    expect(camera.style.transform).not.toContain('Infinity')
    expect(Number(svg.getAttribute('width'))).toBeCloseTo(1000, 1)
    expect(Number(svg.getAttribute('height'))).toBeCloseTo(750, 1)
  })
})
