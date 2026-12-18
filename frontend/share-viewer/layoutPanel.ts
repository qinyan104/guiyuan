import type { ShareData } from './types'

const displayKeys = ['showBirth', 'showDeath', 'showAge', 'showNote', 'showStatus', 'showPhoto', 'showLineage'] as const
const DEFAULT_CARD_BACKGROUND = '#f3f1eb'
const DEFAULT_COMPACT_NAME_COLOR = '#1d1d1f'

function normalizeHex(color?: string): string {
  return (color || '').trim().toLowerCase()
}

function getCompactStep(nameLength: number, fontSize: number): number {
  if (nameLength === 2) return fontSize * 1.9
  if (nameLength === 3) return fontSize * 1.55
  return fontSize * 1.28
}

export function setupLayoutPanel(data: ShareData, camera: HTMLElement): void {
  const button = document.getElementById('layout-btn')
  const panel = document.getElementById('layout-panel')
  if (!button || !panel) return

  const svgAtMount = camera.querySelector('svg')
  const isCompactMode =
    data.settings?.showCard === false ||
    (svgAtMount !== null &&
      svgAtMount.querySelector('.person-card--compact-mode') !== null &&
      svgAtMount.querySelector('.person-card__panel') === null)

  const cardSection = panel.querySelector<HTMLElement>('[data-lp-section="card-appearance"]')
  const compactSection = panel.querySelector<HTMLElement>('[data-lp-section="compact-appearance"]')
  if (cardSection) cardSection.style.display = isCompactMode ? 'none' : ''
  if (compactSection) compactSection.style.display = isCompactMode ? '' : 'none'
  panel.querySelectorAll<HTMLElement>('[data-lp-card-only]').forEach(el => {
    el.style.display = isCompactMode ? 'none' : ''
  })

  const fontScale = document.querySelector<HTMLInputElement>('#lp-font-scale')
  const fontScaleValue = document.getElementById('lp-font-scale-val')
  const radius = document.querySelector<HTMLInputElement>('#lp-radius')
  const radiusValue = document.getElementById('lp-radius-val')
  const shadow = document.querySelector<HTMLInputElement>('#lp-shadow')
  const shadowValue = document.getElementById('lp-shadow-val')
  const background = document.querySelector<HTMLInputElement>('#lp-bg-color')
  const bgSwatches = [...panel.querySelectorAll<HTMLButtonElement>('[data-lp-bg-swatch]')]

  const compactSize = document.querySelector<HTMLInputElement>('#lp-compact-size')
  const compactSizeValue = document.getElementById('lp-compact-size-val')
  const compactNameColor = document.querySelector<HTMLInputElement>('#lp-compact-name-color')
  const compactNameSwatches = [...panel.querySelectorAll<HTMLButtonElement>('[data-lp-compact-name-swatch]')]
  const compactLineColor = document.querySelector<HTMLInputElement>('#lp-compact-line-color')
  const compactLineSwatches = [...panel.querySelectorAll<HTMLButtonElement>('[data-lp-compact-line-swatch]')]

  const toggles = [...panel.querySelectorAll<HTMLInputElement>('[data-lp-toggle]')].flatMap(input => {
    const key = displayKeys.find(k => k === input.dataset.lpToggle)
    return key ? [{ input, key }] : []
  })

  const initialSettings = {
    fontScale: 1,
    cardRadius: 24,
    cardShadowOpacity: 18,
    cardBackgroundColor: '#F3F1EB',
    compactNameSize: 22,
    compactNameColor: '#1D1D1F',
    compactLineColor: '#B5A99A',
    showBirth: true,
    showDeath: true,
    showAge: true,
    showNote: true,
    showStatus: true,
    showPhoto: true,
    showLineage: true,
    ...data.settings,
  }

  let state = { ...initialSettings }
  let customBackgroundActive =
    Boolean(initialSettings.cardBackgroundColor) &&
    normalizeHex(initialSettings.cardBackgroundColor) !== DEFAULT_CARD_BACKGROUND
  let customCompactNameActive =
    Boolean(initialSettings.compactNameColor) &&
    normalizeHex(initialSettings.compactNameColor) !== DEFAULT_COMPACT_NAME_COLOR

  function syncSwatches(): void {
    const activeBg = customBackgroundActive ? normalizeHex(state.cardBackgroundColor) : DEFAULT_CARD_BACKGROUND
    bgSwatches.forEach(swatch => {
      swatch.classList.toggle('active', normalizeHex(swatch.dataset.lpBgSwatch) === activeBg)
    })
    const activeName = customCompactNameActive ? normalizeHex(state.compactNameColor) : DEFAULT_COMPACT_NAME_COLOR
    compactNameSwatches.forEach(swatch => {
      swatch.classList.toggle('active', normalizeHex(swatch.dataset.lpCompactNameSwatch) === activeName)
    })
    const activeLine = normalizeHex(state.compactLineColor)
    compactLineSwatches.forEach(swatch => {
      swatch.classList.toggle('active', normalizeHex(swatch.dataset.lpCompactLineSwatch) === activeLine)
    })
  }

  function syncInputs(): void {
    if (fontScale) fontScale.value = String(state.fontScale || 1)
    if (fontScaleValue) fontScaleValue.textContent = `${Number(state.fontScale || 1).toFixed(2)}x`
    if (radius) radius.value = String(state.cardRadius)
    if (radiusValue) radiusValue.textContent = `${state.cardRadius}px`
    if (shadow) shadow.value = String(state.cardShadowOpacity ?? 18)
    if (shadowValue) shadowValue.textContent = `${state.cardShadowOpacity ?? 18}%`
    if (background && state.cardBackgroundColor) background.value = state.cardBackgroundColor
    if (compactSize) compactSize.value = String(state.compactNameSize ?? 22)
    if (compactSizeValue) compactSizeValue.textContent = `${state.compactNameSize ?? 22}px`
    if (compactNameColor && state.compactNameColor) compactNameColor.value = state.compactNameColor
    if (compactLineColor && state.compactLineColor) compactLineColor.value = state.compactLineColor
    toggles.forEach(({ input, key }) => {
      input.checked = state[key] !== false
    })
    syncSwatches()
  }

  function applyToSvg(): void {
    const svg = camera.querySelector('svg')
    if (!svg) return

    const toggleSelector = (selector: string, visible: boolean): void => {
      svg.querySelectorAll<SVGElement>(selector).forEach(element => {
        element.style.display = visible ? '' : 'none'
      })
    }

    if (isCompactMode) {
      const nextSize = Number(state.compactNameSize) || 22
      svg.querySelectorAll<SVGTextElement>('.person-card__name--compact').forEach(text => {
        text.style.fontSize = `${nextSize}px`
        text.setAttribute('y', String(nextSize + 10))
        const tspans = [...text.querySelectorAll('tspan')]
        const step = getCompactStep(tspans.length || 2, nextSize)
        tspans.forEach((tspan, index) => {
          tspan.setAttribute('dy', index === 0 ? '0' : String(step))
        })
        if (customCompactNameActive && state.compactNameColor) {
          text.style.fill = state.compactNameColor
        } else {
          text.style.fill = 'var(--card-compact-name-fill, var(--card-name-fill, #1D1D1F))'
        }
      })
      if (state.compactLineColor) {
        svg.querySelectorAll<SVGElement>('.person-card__drop-line').forEach(line => {
          line.setAttribute('stroke', state.compactLineColor)
        })
        svg.querySelectorAll<SVGElement>('.person-card__knot-ring').forEach(ring => {
          ring.setAttribute('stroke', state.compactLineColor)
        })
        svg.querySelectorAll<SVGElement>('.person-card__knot-core').forEach(core => {
          core.setAttribute('fill', state.compactLineColor)
        })
      }
      toggleSelector('.person-card__lineage-text, .person-card__lineage--compact', state.showLineage !== false)
      return
    }

    const shadowOpacity = Number(state.cardShadowOpacity || 0)
    const hasCardShadowFilter = svg.querySelector('#cardShadow') !== null
    svg.querySelectorAll<SVGElement>('.person-card__panel').forEach(element => {
      element.setAttribute('rx', String(state.cardRadius))
      element.setAttribute('ry', String(state.cardRadius))
      if (hasCardShadowFilter) {
        if (shadowOpacity > 0) element.setAttribute('filter', 'url(#cardShadow)')
        else element.removeAttribute('filter')
      }
    })
    svg.querySelector('#cardShadow feDropShadow')?.setAttribute('flood-opacity', (shadowOpacity / 100).toFixed(2))

    const ratio = (Number(state.fontScale) || 1) / (Number(initialSettings.fontScale) || 1)
    svg.querySelectorAll<SVGElement>('.person-card text').forEach(element => {
      let baseSize = element.getAttribute('data-base-font-size')
      if (!baseSize) {
        const computedSize = Number.parseFloat(
          element.style.fontSize || element.getAttribute('font-size') || getComputedStyle(element).fontSize,
        )
        if (computedSize > 0) {
          baseSize = String(computedSize)
          element.setAttribute('data-base-font-size', baseSize)
        }
      }
      if (baseSize) element.style.fontSize = `${(Number.parseFloat(baseSize) * ratio).toFixed(2)}px`
    })

    // Clear per-card inline custom fill overrides so svg-level theme/color controls always take effect.
    svg.querySelectorAll<SVGElement>('.person-card').forEach(card => {
      card.style.removeProperty('--card-panel-fill')
      card.style.removeProperty('--card-hover-fill')
    })
    if (customBackgroundActive && state.cardBackgroundColor) {
      svg.style.setProperty('--card-panel-fill', state.cardBackgroundColor)
      svg.style.setProperty('--card-hover-fill', state.cardBackgroundColor)
    } else {
      svg.style.removeProperty('--card-panel-fill')
      svg.style.removeProperty('--card-hover-fill')
    }

    toggleSelector('.person-card__status', state.showStatus !== false)
    toggleSelector('.person-card__note, .person-card__note-pill', state.showNote !== false)
    toggleSelector('.person-card__lineage-text, .person-card__lineage--compact', state.showLineage !== false)
    toggleSelector('.person-card image, .person-card__seal, .person-card__seal-mark', state.showPhoto !== false)
    svg.querySelectorAll<SVGElement>('.person-card__detail').forEach(element => {
      const text = element.textContent || ''
      let show = true
      if (text.includes('生于')) show = state.showBirth !== false
      else if (text.includes('卒于')) show = state.showDeath !== false
      else if (text.includes('享年') || text.includes('今年')) show = state.showAge !== false
      element.style.display = show ? '' : 'none'
      const previous = element.previousElementSibling
      if (previous instanceof SVGElement && previous.classList.contains('person-card__detail-band'))
        previous.style.display = show ? '' : 'none'
    })
  }

  button.addEventListener('click', event => {
    event.stopPropagation()
    panel.classList.toggle('open')
  })
  document.getElementById('lp-close-btn')?.addEventListener('click', () => panel.classList.remove('open'))
  document.getElementById('lp-reset-btn')?.addEventListener('click', () => {
    state = { ...initialSettings }
    customBackgroundActive =
      Boolean(initialSettings.cardBackgroundColor) &&
      normalizeHex(initialSettings.cardBackgroundColor) !== DEFAULT_CARD_BACKGROUND
    customCompactNameActive =
      Boolean(initialSettings.compactNameColor) &&
      normalizeHex(initialSettings.compactNameColor) !== DEFAULT_COMPACT_NAME_COLOR
    syncInputs()
    applyToSvg()
  })

  fontScale?.addEventListener('input', () => {
    state.fontScale = Number(fontScale.value)
    if (fontScaleValue) fontScaleValue.textContent = `${state.fontScale.toFixed(2)}x`
    applyToSvg()
  })
  radius?.addEventListener('input', () => {
    state.cardRadius = Number(radius.value)
    if (radiusValue) radiusValue.textContent = `${state.cardRadius}px`
    applyToSvg()
  })
  shadow?.addEventListener('input', () => {
    state.cardShadowOpacity = Number(shadow.value)
    if (shadowValue) shadowValue.textContent = `${state.cardShadowOpacity}%`
    applyToSvg()
  })
  background?.addEventListener('input', () => {
    state.cardBackgroundColor = background.value
    customBackgroundActive = normalizeHex(background.value) !== DEFAULT_CARD_BACKGROUND
    syncSwatches()
    applyToSvg()
  })
  bgSwatches.forEach(swatch => {
    swatch.addEventListener('click', () => {
      const color = swatch.dataset.lpBgSwatch
      if (!color) return
      state.cardBackgroundColor = color
      customBackgroundActive = normalizeHex(color) !== DEFAULT_CARD_BACKGROUND
      if (background) background.value = color
      syncSwatches()
      applyToSvg()
    })
  })
  document.getElementById('lp-bg-clear')?.addEventListener('click', () => {
    state.cardBackgroundColor = '#F3F1EB'
    customBackgroundActive = false
    if (background) background.value = '#F3F1EB'
    syncSwatches()
    applyToSvg()
  })

  compactSize?.addEventListener('input', () => {
    state.compactNameSize = Number(compactSize.value)
    if (compactSizeValue) compactSizeValue.textContent = `${state.compactNameSize}px`
    applyToSvg()
  })
  compactNameColor?.addEventListener('input', () => {
    state.compactNameColor = compactNameColor.value
    customCompactNameActive = normalizeHex(compactNameColor.value) !== DEFAULT_COMPACT_NAME_COLOR
    syncSwatches()
    applyToSvg()
  })
  compactNameSwatches.forEach(swatch => {
    swatch.addEventListener('click', () => {
      const color = swatch.dataset.lpCompactNameSwatch
      if (!color) return
      state.compactNameColor = color
      customCompactNameActive = normalizeHex(color) !== DEFAULT_COMPACT_NAME_COLOR
      if (compactNameColor) compactNameColor.value = color
      syncSwatches()
      applyToSvg()
    })
  })
  document.getElementById('lp-compact-name-clear')?.addEventListener('click', () => {
    state.compactNameColor = '#1D1D1F'
    customCompactNameActive = false
    if (compactNameColor) compactNameColor.value = '#1D1D1F'
    syncSwatches()
    applyToSvg()
  })
  compactLineColor?.addEventListener('input', () => {
    state.compactLineColor = compactLineColor.value
    syncSwatches()
    applyToSvg()
  })
  compactLineSwatches.forEach(swatch => {
    swatch.addEventListener('click', () => {
      const color = swatch.dataset.lpCompactLineSwatch
      if (!color) return
      state.compactLineColor = color
      if (compactLineColor) compactLineColor.value = color
      syncSwatches()
      applyToSvg()
    })
  })

  toggles.forEach(({ input, key }) => {
    input.addEventListener('change', () => {
      state[key] = input.checked
      applyToSvg()
    })
  })

  syncInputs()
}
