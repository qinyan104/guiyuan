import type {
  FamilyBranchMode,
  FamilyUnit,
  LineSegment,
  PositionedCard,
  PublicationData,
  PublicationLayout,
  PublicationPaper,
  PublicationSettings,
} from '../types/family'
import { resolveFamilyBranchMode } from './familyBranchMode'

interface TreeNode {
  id: string
  adults: string[]
  branchMode?: FamilyBranchMode
  entryPersonId?: string
  outMarriageEntryPersonId?: string
  inLawAdultIds: string[]
  relationBadge?: string
  children: TreeNode[]
  width: number
  height: number
  adultBlockWidth: number
  adultAnchorOffset: number
  leftExtent: number
  rightExtent: number
  childrenRowWidth: number
}

const TITLE_AREA_HEIGHT = 0

export const PAPER_PRESETS: Record<PublicationPaper, { width: number; height: number }> = {
  A4: { width: 1123, height: 794 },
  A3: { width: 1587, height: 1123 },
}

function getCardDimensions(settings: PublicationSettings): { width: number; height: number; partnerGap: number } {
  if (settings.showCard) {
    const width = settings.cardWidth
    const height = Math.round(width * 1.84)
    return { width, height, partnerGap: settings.partnerGap }
  }
  return { width: 32, height: 110, partnerGap: 16 }
}

function isPersonId(value: string | undefined): value is string {
  return typeof value === 'string' && value.length > 0
}

function buildAdultFamilyMap(families: Record<string, FamilyUnit>): Map<string, string> {
  const map = new Map<string, string>()

  Object.values(families).forEach(family => {
    family.adults.filter(isPersonId).forEach(adultId => {
      if (!map.has(adultId)) {
        map.set(adultId, family.id)
      }
    })
  })

  return map
}

function buildChildFamiliesMap(families: Record<string, FamilyUnit>): {
  childPersonIds: Set<string>
  childFamiliesMap: Map<string, FamilyUnit[]>
} {
  const childPersonIds = new Set<string>()
  const childFamiliesMap = new Map<string, FamilyUnit[]>()
  for (const family of Object.values(families)) {
    for (const childId of family.children) {
      childPersonIds.add(childId)
      const list = childFamiliesMap.get(childId)
      if (list) {
        list.push(family)
      } else {
        childFamiliesMap.set(childId, [family])
      }
    }
  }
  return { childPersonIds, childFamiliesMap }
}

function resolvePrimaryParentFamilyId(
  personId: string,
  data: PublicationData,
  childFamiliesMap?: Map<string, FamilyUnit[]>,
): string | undefined {
  const explicit = data.people[personId]?.primaryParentFamilyId
  if (explicit && data.families[explicit]?.children.includes(personId)) {
    return explicit
  }
  const childFamilies =
    childFamiliesMap?.get(personId) ?? Object.values(data.families).filter(family => family.children.includes(personId))
  const bioFamily = childFamilies.find(
    family => !family.childRelations?.[personId] || family.childRelations[personId] === 'biological',
  )
  return bioFamily?.id ?? childFamilies[0]?.id
}

function resolveChildRelationBadge(
  childId: string,
  familyId: string,
  data: PublicationData,
  isPrimary: boolean,
  childFamiliesMap?: Map<string, FamilyUnit[]>,
): string | undefined {
  const currentType = data.families[familyId]?.childRelations?.[childId]
  if (!isPrimary) {
    const primaryId = resolvePrimaryParentFamilyId(childId, data, childFamiliesMap)
    const primaryType = primaryId ? data.families[primaryId]?.childRelations?.[childId] : undefined
    return primaryType === 'adoptive' || primaryType === 'co_heir' ? '出嗣' : '另系'
  }
  if (currentType === 'adoptive') return '嗣'
  if (currentType === 'co_heir') return '祧'
  if (currentType === 'foster') return '养'
  return undefined
}

function buildTreeNode(
  familyId: string,
  data: PublicationData,
  adultFamilyMap: Map<string, string>,
  childPersonIds: ReadonlySet<string>,
  childFamiliesMap: Map<string, FamilyUnit[]>,
  visited = new Set<string>(),
  entryPersonId?: string,
  outMarriageEntryPersonId?: string,
  globalVisited = new Set<string>(),
): TreeNode {
  const family = data.families[familyId]
  const familyAdults = family?.adults.filter(isPersonId) ?? []
  const branchMode = family ? resolveFamilyBranchMode(data, familyId, childPersonIds) : undefined

  if (!family || globalVisited.has(familyId)) {
    return {
      id: !family ? `missing:${familyId}` : `cross:${familyId}`,
      adults: family ? familyAdults : [],
      branchMode,
      entryPersonId,
      outMarriageEntryPersonId,
      inLawAdultIds: [],
      children: [],
      width: 0,
      height: 0,
      adultBlockWidth: 0,
      adultAnchorOffset: 0,
      leftExtent: 0,
      rightExtent: 0,
      childrenRowWidth: 0,
    }
  }

  globalVisited.add(familyId)
  // Reuse the current recursion-path set. Copying it for every family makes
  // a long lineage quadratic in both allocations and membership work.
  visited.add(familyId)

  const children = family.children.map(childId => {
    const isPrimary = resolvePrimaryParentFamilyId(childId, data, childFamiliesMap) === familyId
    const relationBadge = resolveChildRelationBadge(childId, familyId, data, isPrimary, childFamiliesMap)
    const childFamilyId = isPrimary ? adultFamilyMap.get(childId) : undefined
    if (childFamilyId && !visited.has(childFamilyId) && !globalVisited.has(childFamilyId)) {
      const branchMode = resolveFamilyBranchMode(data, childFamilyId, childPersonIds)
      if (branchMode === 'married-out') {
        const node = buildTreeNode(
          childFamilyId,
          data,
          adultFamilyMap,
          childPersonIds,
          childFamiliesMap,
          visited,
          childId,
          childId,
          globalVisited,
        )
        node.inLawAdultIds = node.adults.filter(adultId => adultId !== childId)
        node.relationBadge = relationBadge
        return node
      }

      const node = buildTreeNode(
        childFamilyId,
        data,
        adultFamilyMap,
        childPersonIds,
        childFamiliesMap,
        visited,
        childId,
        undefined,
        globalVisited,
      )
      if (branchMode === 'uxorilocal') {
        node.inLawAdultIds = node.adults.filter(adultId => adultId !== childId)
      }
      node.relationBadge = relationBadge

      return node
    }

    return {
      id: isPrimary ? `leaf:${childId}` : `ref:${familyId}:${childId}`,
      adults: [childId],
      branchMode: undefined,
      entryPersonId: childId,
      outMarriageEntryPersonId: undefined,
      inLawAdultIds: [],
      relationBadge,
      children: [],
      width: 0,
      height: 0,
      adultBlockWidth: 0,
      adultAnchorOffset: 0,
      leftExtent: 0,
      rightExtent: 0,
      childrenRowWidth: 0,
    }
  })

  const result = {
    id: familyId,
    adults: familyAdults,
    branchMode,
    entryPersonId,
    outMarriageEntryPersonId,
    inLawAdultIds: [],
    children,
    width: 0,
    height: 0,
    adultBlockWidth: 0,
    adultAnchorOffset: 0,
    leftExtent: 0,
    rightExtent: 0,
    childrenRowWidth: 0,
  }
  visited.delete(familyId)
  return result
}

// ─── Modern Style Layout (Existing) ──────────────────────────────

function measureNodeModern(node: TreeNode, settings: PublicationSettings): { generations: number } {
  const { width: cardWidth, height: cardHeight, partnerGap } = getCardDimensions(settings)
  node.adultBlockWidth = node.adults.length * cardWidth + Math.max(0, node.adults.length - 1) * partnerGap
  const entryAdultIndex = node.entryPersonId ? node.adults.indexOf(node.entryPersonId) : -1
  node.adultAnchorOffset =
    entryAdultIndex >= 0 ? entryAdultIndex * (cardWidth + partnerGap) + cardWidth / 2 : node.adultBlockWidth / 2

  if (node.children.length === 0) {
    node.leftExtent = node.adultAnchorOffset
    node.rightExtent = node.adultBlockWidth - node.adultAnchorOffset
    node.width = node.leftExtent + node.rightExtent
    node.height = cardHeight
    node.childrenRowWidth = 0
    return { generations: 1 }
  }

  let childWidth = 0
  let maxChildHeight = 0
  let maxGenerations = 0

  node.children.forEach((child, index) => {
    const { generations } = measureNodeModern(child, settings)
    childWidth += child.width
    if (index > 0) {
      childWidth += settings.siblingGap
    }
    maxChildHeight = Math.max(maxChildHeight, child.height)
    maxGenerations = Math.max(maxGenerations, generations)
  })

  node.childrenRowWidth = childWidth

  if (node.children.length === 1) {
    const onlyChild = node.children[0]
    const childAnchorOffset = node.adultBlockWidth / 2 - node.adultAnchorOffset

    node.leftExtent = Math.max(node.adultAnchorOffset, onlyChild.leftExtent - childAnchorOffset)
    node.rightExtent = Math.max(
      node.adultBlockWidth - node.adultAnchorOffset,
      childAnchorOffset + onlyChild.rightExtent,
    )
  } else {
    const childCenterOffset = node.adultBlockWidth / 2 - node.adultAnchorOffset

    node.leftExtent = Math.max(node.adultAnchorOffset, childWidth / 2 - childCenterOffset)
    node.rightExtent = Math.max(node.adultBlockWidth - node.adultAnchorOffset, childWidth / 2 + childCenterOffset)
  }

  node.width = node.leftExtent + node.rightExtent
  node.height = cardHeight + settings.generationGap + maxChildHeight

  return { generations: maxGenerations + 1 }
}

function placeNodeModern(
  node: TreeNode,
  anchorX: number,
  originY: number,
  settings: PublicationSettings,
  cards: PositionedCard[],
  lines: LineSegment[],
): number {
  const { width: cardWidth, height: cardHeight, partnerGap } = getCardDimensions(settings)
  const adultStartX = anchorX - node.adultAnchorOffset
  const adultCenterX = adultStartX + node.adultBlockWidth / 2

  node.adults.forEach((adultId, index) => {
    const lineageRole = node.outMarriageEntryPersonId
      ? adultId === node.outMarriageEntryPersonId
        ? 'married-out'
        : node.inLawAdultIds.includes(adultId)
          ? 'in-law'
          : undefined
      : node.branchMode === 'uxorilocal' && adultId === node.entryPersonId
        ? 'uxorilocal'
        : node.inLawAdultIds.includes(adultId)
          ? 'in-law'
          : undefined

    cards.push({
      personId: adultId,
      x: adultStartX + index * (cardWidth + partnerGap),
      y: originY,
      width: cardWidth,
      height: cardHeight,
      lineageRole,
      relationBadge: adultId === node.entryPersonId ? node.relationBadge : undefined,
    })
  })

  if (node.adults.length > 1) {
    for (let i = 0; i < node.adults.length - 1; i++) {
      const leftCardX = adultStartX + i * (cardWidth + partnerGap)
      const rightCardX = leftCardX + cardWidth + partnerGap
      const partnerY = originY + cardHeight / 2

      lines.push({
        x1: leftCardX + cardWidth,
        y1: partnerY,
        x2: rightCardX,
        y2: partnerY,
        type: 'spousal',
      })
    }
  }

  if (node.children.length === 0) {
    return anchorX
  }

  const childrenY = originY + cardHeight + settings.generationGap
  const childBarY = childrenY - 48
  const childAnchors: number[] = []

  if (node.children.length === 1) {
    const onlyChild = node.children[0]
    placeNodeModern(onlyChild, adultCenterX, childrenY, settings, cards, lines)
    childAnchors.push(adultCenterX)
  } else {
    let childStartX = adultCenterX - node.childrenRowWidth / 2

    node.children.forEach(child => {
      const childAnchorX = childStartX + child.leftExtent
      placeNodeModern(child, childAnchorX, childrenY, settings, cards, lines)
      childAnchors.push(childAnchorX)
      childStartX += child.width + settings.siblingGap
    })
  }

  const parentAnchorY = node.adults.length > 1 ? originY + cardHeight / 2 : originY + cardHeight

  lines.push({
    x1: adultCenterX,
    y1: parentAnchorY,
    x2: adultCenterX,
    y2: childBarY,
  })

  const barStartX = Math.min(adultCenterX, childAnchors[0])
  const barEndX = Math.max(adultCenterX, childAnchors[childAnchors.length - 1])

  if (barStartX !== barEndX) {
    lines.push({
      x1: barStartX,
      y1: childBarY,
      x2: barEndX,
      y2: childBarY,
    })
  }

  childAnchors.forEach(childAnchorX => {
    lines.push({
      x1: childAnchorX,
      y1: childBarY,
      x2: childAnchorX,
      y2: childrenY,
    })
  })

  return anchorX
}

// ─── Su Style Layout (Vertical / Indented) ───────────────────────

function measureNodeSu(node: TreeNode, settings: PublicationSettings): { generations: number } {
  const { width: cardWidth, height: cardHeight, partnerGap } = getCardDimensions(settings)
  node.adultBlockWidth = node.adults.length * cardWidth + Math.max(0, node.adults.length - 1) * partnerGap
  node.adultAnchorOffset = 0 // Anchor top-left for Su style

  if (node.children.length === 0) {
    node.width = node.adultBlockWidth
    node.height = cardHeight
    return { generations: 1 }
  }

  let maxWidth = node.adultBlockWidth
  let totalHeight = cardHeight + settings.siblingGap // Initial height with gap
  let maxGenerations = 0

  node.children.forEach(child => {
    const { generations } = measureNodeSu(child, settings)
    const indent = cardWidth * 0.75
    maxWidth = Math.max(maxWidth, indent + child.width)
    totalHeight += child.height + settings.siblingGap
    maxGenerations = Math.max(maxGenerations, generations)
  })

  node.width = maxWidth
  node.height = totalHeight
  return { generations: maxGenerations + 1 }
}

function placeNodeSu(
  node: TreeNode,
  startX: number,
  startY: number,
  settings: PublicationSettings,
  cards: PositionedCard[],
  lines: LineSegment[],
) {
  const { width: cardWidth, height: cardHeight, partnerGap } = getCardDimensions(settings)
  const indent = cardWidth * 0.75
  const parentAnchorX = startX + cardWidth / 2
  const parentAnchorY = startY + cardHeight

  // Place adults
  node.adults.forEach((adultId, index) => {
    cards.push({
      personId: adultId,
      x: startX + index * (cardWidth + partnerGap),
      y: startY,
      width: cardWidth,
      height: cardHeight,
      relationBadge: adultId === node.entryPersonId ? node.relationBadge : undefined,
    })
  })

  // Horizontal partner line
  if (node.adults.length > 1) {
    for (let i = 0; i < node.adults.length - 1; i++) {
      const partnerY = startY + cardHeight / 2
      const leftCardX = startX + i * (cardWidth + partnerGap)
      const rightCardX = leftCardX + cardWidth + partnerGap

      lines.push({
        x1: leftCardX + cardWidth,
        y1: partnerY,
        x2: rightCardX,
        y2: partnerY,
        type: 'spousal',
      })
    }
  }

  if (node.children.length === 0) return

  let currentY = startY + cardHeight + settings.siblingGap

  node.children.forEach((child, index) => {
    const childX = startX + indent
    const childY = currentY

    // Recursive place
    placeNodeSu(child, childX, childY, settings, cards, lines)

    // Connector: Parent Spine (Vertical)
    lines.push({
      x1: parentAnchorX,
      y1: index === 0 ? parentAnchorY : currentY - settings.siblingGap,
      x2: parentAnchorX,
      y2: childY + cardHeight / 2,
    })

    // Connector: To Child (Horizontal)
    lines.push({
      x1: parentAnchorX,
      y1: childY + cardHeight / 2,
      x2: childX,
      y2: childY + cardHeight / 2,
    })

    currentY += child.height + settings.siblingGap
  })
}

// ─── Ou Style Layout (Grid / Traditional Matrix) ─────────────────

function placeNodeOu(
  node: TreeNode,
  anchorX: number,
  originY: number,
  settings: PublicationSettings,
  cards: PositionedCard[],
  lines: LineSegment[],
) {
  // Use modern placement as base, but ensure grid alignment
  placeNodeModern(node, anchorX, originY, settings, cards, lines)
}

// ─── Main Entry ──────────────────────────────────────────────────

function finiteOr(value: number, fallback: number, min = 0): number {
  return Number.isFinite(value) ? Math.max(min, value) : fallback
}

function sanitizeLayoutSettings(raw: PublicationSettings): PublicationSettings {
  return {
    ...raw,
    cardWidth: finiteOr(raw.cardWidth, 130, 40),
    generationGap: finiteOr(raw.generationGap, 56, 8),
    siblingGap: finiteOr(raw.siblingGap, 28, 4),
    partnerGap: finiteOr(raw.partnerGap, 18, 2),
    paddingX: finiteOr(raw.paddingX, 48, 0),
    paddingY: finiteOr(raw.paddingY, 48, 0),
  }
}

export function layoutPublication(data: PublicationData, rawSettings: PublicationSettings): PublicationLayout {
  const settings = sanitizeLayoutSettings(rawSettings)
  const paper = PAPER_PRESETS[settings.paper] || Object.values(PAPER_PRESETS)[0]
  const cards: PositionedCard[] = []
  const lines: LineSegment[] = []
  const adultFamilyMap = buildAdultFamilyMap(data.families)
  const { childPersonIds, childFamiliesMap } = buildChildFamiliesMap(data.families)
  const rootFamilyId = data.families[data.focusFamilyId] ? data.focusFamilyId : Object.keys(data.families)[0]
  const tree = buildTreeNode(rootFamilyId, data, adultFamilyMap, childPersonIds, childFamiliesMap)

  let width: number
  let height: number
  let generations: number

  if (settings.layoutMode === 'su') {
    const res = measureNodeSu(tree, settings)
    generations = res.generations
    width = tree.width + settings.paddingX * 2
    height = tree.height + settings.paddingY * 2
    placeNodeSu(tree, settings.paddingX, settings.paddingY, settings, cards, lines)
  } else {
    // Ou and Modern share same measurement for now
    const res = measureNodeModern(tree, settings)
    generations = res.generations
    width = tree.width + settings.paddingX * 2
    height = tree.height + settings.paddingY * 2
    const treeX = settings.paddingX + tree.leftExtent
    const treeY = settings.paddingY

    if (settings.layoutMode === 'ou') {
      placeNodeOu(tree, treeX, treeY, settings, cards, lines)
    } else {
      placeNodeModern(tree, treeX, treeY, settings, cards, lines)
    }
  }

  return {
    width,
    height,
    cards,
    lines,
    displayedPeople: cards.length,
    generationCount: generations,
    pageCount: Math.max(1, Math.ceil(width / paper.width) * Math.ceil(height / paper.height)),
    paperPixelWidth: paper.width,
    paperPixelHeight: paper.height,
    titleAreaHeight: TITLE_AREA_HEIGHT,
  }
}
