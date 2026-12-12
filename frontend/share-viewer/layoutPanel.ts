import type { ShareData } from './types'

const displayKeys = [
  'showCard',
  'showBirth',
  'showDeath',
  'showAge',
  'showNote',
  'showStatus',
  'showPhoto',
  'showLineage',
] as const

export function setupLayoutPanel(data: ShareData, camera: HTMLElement): void {
  const button = document.getElementById('layout-btn')
  const panel = document.getElementById('layout-panel')
  if (!button || !panel) return
  const fontScale = document.querySelector<HTMLInputElement>('#lp-font-scale')
  const fontScaleValue = document.getElementById('lp-font-scale-val')
  const radius = document.querySelector<HTMLInputElement>('#lp-radius')
  const radiusValue = document.getElementById('lp-radius-val')
  const shadow = document.querySelector<HTMLInputElement>('#lp-shadow')
  const shadowValue = document.getElementById('lp-shadow-val')
  const background = document.querySelector<HTMLInputElement>('#lp-bg-color')
  const toggles = [...panel.querySelectorAll<HTMLInputElement>('[data-lp-toggle]')].flatMap(input => {
    const key = displayKeys.find(key => key === input.dataset.lpToggle)
    return key ? [{ input, key }] : []
  })
  const initialSettings = {
    fontScale: 1,
    cardRadius: 24,
    cardShadowOpacity: 18,
    cardBackgroundColor: '',
    showCard: true,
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
  let customBackgroundActive = false

  function syncInputs(): void {
    if (fontScale) fontScale.value = String(state.fontScale || 1)
    if (fontScaleValue) fontScaleValue.textContent = `${Number(state.fontScale || 1).toFixed(2)}x`
    if (radius) radius.value = String(state.cardRadius)
    if (radiusValue) radiusValue.textContent = `${state.cardRadius}px`
    if (shadow) shadow.value = String(state.cardShadowOpacity ?? 18)
    if (shadowValue) shadowValue.textContent = `${state.cardShadowOpacity ?? 18}%`
    if (background && state.cardBackgroundColor) background.value = state.cardBackgroundColor
    toggles.forEach(({ input, key }) => {
      input.checked = state[key] !== false
    })
  }

  function applyToSvg(): void {
    const svg = camera.querySelector('svg')
    if (!svg) return
    svg.querySelectorAll<SVGElement>('.person-card__panel').forEach(element => {
      element.setAttribute('rx', String(state.cardRadius))
      element.setAttribute('ry', String(state.cardRadius))
      element.style.display = state.showCard !== false ? '' : 'none'
    })
    svg
      .querySelector('#cardShadow feDropShadow')
      ?.setAttribute('flood-opacity', (Number(state.cardShadowOpacity || 0) / 100).toFixed(2))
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
    if (customBackgroundActive && state.cardBackgroundColor)
      svg.style.setProperty('--card-panel-fill', state.cardBackgroundColor)
    else svg.style.removeProperty('--card-panel-fill')

    const toggleSelector = (selector: string, visible: boolean): void => {
      svg.querySelectorAll<SVGElement>(selector).forEach(element => {
        element.style.display = visible ? '' : 'none'
      })
    }
    toggleSelector(
      '.person-card__header, .person-card__divider, .person-card__accent-frame, .ou-decorations',
      state.showCard !== false,
    )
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

  button.addEventListener('click', () => panel.classList.toggle('open'))
  document.getElementById('lp-close-btn')?.addEventListener('click', () => panel.classList.remove('open'))
  document.getElementById('lp-reset-btn')?.addEventListener('click', () => {
    state = { ...initialSettings }
    customBackgroundActive = false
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
    customBackgroundActive = true
    applyToSvg()
  })
  document.getElementById('lp-bg-clear')?.addEventListener('click', () => {
    customBackgroundActive = false
    applyToSvg()
  })
  toggles.forEach(({ input, key }) => {
    input.addEventListener('change', () => {
      state[key] = input.checked
      applyToSvg()
    })
  })
  syncInputs()
}
