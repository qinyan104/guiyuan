import type { PositionedCard, PublicationSettings } from '../types/family'

export interface CardTexture {
  personId: string
  image: HTMLImageElement
  /** layout-space bounds of the texture, including shadow padding */
  x: number
  y: number
  width: number
  height: number
}

const SHADOW_PADDING = 40

function childRules(rule: CSSRule): CSSRuleList | null {
  const nested = (rule as CSSRule & { cssRules?: CSSRuleList }).cssRules
  return nested && nested.length > 0 ? nested : null
}

function collectRules(rules: CSSRuleList, output: string[]) {
  for (const rule of Array.from(rules)) {
    const nested = childRules(rule)
    if (nested) {
      collectRules(nested, output)
      continue
    }
    const cssText = rule.cssText
    if (cssText.includes('person-card') || cssText.includes('card-seal') || cssText.startsWith('@font-face')) {
      output.push(cssText)
    }
  }
}

function collectCssVariables(element: Element): string {
  const computed = getComputedStyle(element)
  const names = new Set<string>()
  const collectDeclarations = (rules: CSSRuleList) => {
    for (const rule of Array.from(rules)) {
      const nested = childRules(rule)
      if (nested) {
        collectDeclarations(nested)
        continue
      }
      for (const match of rule.cssText.matchAll(/(--[\w-]+)\s*:/g)) names.add(match[1])
    }
  }
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      collectDeclarations(sheet.cssRules)
    } catch {
      // Cross-origin stylesheets are skipped.
    }
  }
  const vars = [...names]
    .map(name => [name, computed.getPropertyValue(name).trim()] as const)
    .filter(([, value]) => value.length > 0)
    .map(([name, value]) => `${name}:${value}`)
  return `:root{${vars.join(';')}}`
}

function buildStandaloneSvg(
  root: Element,
  card: PositionedCard,
  cssText: string,
  shadowColor: string,
  shadowOpacity: number,
  scale: number,
): { source: string; pixelWidth: number; pixelHeight: number } {
  const cardElement = root.querySelector<SVGGElement>(`.person-card[data-person-id="${CSS.escape(card.personId)}"]`)
  if (!cardElement) throw new Error(`找不到人物卡片：${card.personId}`)

  const clone = cardElement.cloneNode(true) as SVGGElement
  const padding = SHADOW_PADDING
  const viewX = card.x - padding
  const viewY = card.y - padding
  const viewWidth = card.width + padding * 2
  const viewHeight = card.height + padding * 2
  const pixelWidth = Math.ceil(viewWidth * scale)
  const pixelHeight = Math.ceil(viewHeight * scale)
  const safeCssText = cssText.replaceAll('&', '&amp;').replaceAll('<', '&lt;')

  const source = `<svg xmlns="http://www.w3.org/2000/svg" width="${pixelWidth}" height="${pixelHeight}" viewBox="${viewX} ${viewY} ${viewWidth} ${viewHeight}"><style>${safeCssText}</style><defs><filter id="cardShadow" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="6" stdDeviation="8" flood-color="${shadowColor}" flood-opacity="${shadowOpacity}"/></filter></defs>${new XMLSerializer().serializeToString(clone)}</svg>`
  return { source, pixelWidth, pixelHeight }
}

async function loadSvgImage(source: string): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(new Blob([source], { type: 'image/svg+xml;charset=utf-8' }))
  try {
    const image = new Image()
    image.decoding = 'async'
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve()
      image.onerror = () => reject(new Error('SVG 纹理加载失败'))
      image.src = url
    })
    await image.decode().catch(() => undefined)
    return image
  } finally {
    URL.revokeObjectURL(url)
  }
}

export async function rasterizeCards(
  sourceSvg: SVGSVGElement,
  cards: PositionedCard[],
  settings: PublicationSettings,
  textureScale: number,
): Promise<Map<string, CardTexture>> {
  const cssRules: string[] = []
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      collectRules(sheet.cssRules, cssRules)
    } catch {
      // Cross-origin stylesheets are skipped.
    }
  }
  const cssText = `${collectCssVariables(sourceSvg)}${cssRules.join('\n')}`
  const shadowColor = getComputedStyle(sourceSvg).getPropertyValue('--color-neutral-8').trim() || '#6d4f31'
  const shadowOpacity = settings.cardShadowOpacity / 100

  const entries = await Promise.all(
    cards.map(async card => {
      const prepared = buildStandaloneSvg(sourceSvg, card, cssText, shadowColor, shadowOpacity, textureScale)
      const image = await loadSvgImage(prepared.source)
      return [
        card.personId,
        {
          personId: card.personId,
          image,
          x: card.x - SHADOW_PADDING,
          y: card.y - SHADOW_PADDING,
          width: card.width + SHADOW_PADDING * 2,
          height: card.height + SHADOW_PADDING * 2,
        },
      ] as const
    }),
  )
  return new Map(entries)
}
