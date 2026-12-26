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

function unwrapRaw<T>(value: T): T {
  const raw = (value as { __v_raw?: T } | null | undefined)?.__v_raw
  return raw ? unwrapRaw(raw) : value
}

interface TreeNode {
  adults: string[]
  marriageGroups: Array<{ spouseIds: string[]; children: TreeNode[]; isRemarried: boolean }>
  children: TreeNode[]
  placements: Array<{ child: TreeNode; offsetX: number }>
  branchMode?: FamilyBranchMode
  entryPersonId?: string
  outMarriageEntryPersonId?: string
  inLawAdultIds: string[]
  relationBadge?: string
  adultBlockWidth: number
  adultAnchorOffset: number
  leftContour: number[]
  rightContour: number[]
  width: number
  height: number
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

function buildAdultFamilyMap(data: PublicationData): Map<string, FamilyUnit[]> {
  const map = new Map<string, FamilyUnit[]>()
  for (const family of Object.values(data.families)) {
    for (const adultId of family.adults) {
      if (!isPersonId(adultId) || !data.people[adultId]) continue
      const families = map.get(adultId) ?? []
      families.push(family)
      map.set(adultId, families)
    }
  }
  for (const [adultId, families] of map) {
    families.sort((a, b) => {
      const remarried = (family: FamilyUnit) =>
        family.adults.some(id => id !== adultId && family.adultRelations?.[id] === 'remarried') ? 1 : 0
      return remarried(a) - remarried(b)
    })
  }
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
      const list = childFamiliesMap.get(childId) ?? []
      list.push(family)
      childFamiliesMap.set(childId, list)
    }
  }
  return { childPersonIds, childFamiliesMap }
}

function resolvePrimaryParentFamilyId(
  personId: string,
  data: PublicationData,
  childFamiliesMap: Map<string, FamilyUnit[]>,
): string | undefined {
  const explicit = data.people[personId]?.primaryParentFamilyId
  if (explicit && data.families[explicit]?.children.includes(personId)) return explicit
  const childFamilies = childFamiliesMap.get(personId) ?? []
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
  childFamiliesMap: Map<string, FamilyUnit[]>,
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

function emptyNode(adults: string[], entryPersonId?: string, relationBadge?: string): TreeNode {
  return {
    adults,
    marriageGroups: [],
    children: [],
    placements: [],
    entryPersonId,
    inLawAdultIds: [],
    relationBadge,
    adultBlockWidth: 0,
    adultAnchorOffset: 0,
    leftContour: [],
    rightContour: [],
    width: 0,
    height: 0,
  }
}

function buildTreeNode(
  rootFamilyId: string,
  data: PublicationData,
  adultFamilyMap: Map<string, FamilyUnit[]>,
  childPersonIds: ReadonlySet<string>,
  childFamiliesMap: Map<string, FamilyUnit[]>,
  globalVisited: Set<string>,
  rootEntryPersonId?: string,
  rootRelationBadge?: string,
): TreeNode {
  function initNode(
    familyId: string,
    entryPersonId?: string,
    relationBadge?: string,
  ): {
    node: TreeNode
    attachedFamilies: FamilyUnit[]
    focalAdult?: string
  } {
    const family = data.families[familyId]
    if (!family || globalVisited.has(familyId)) {
      return {
        node: emptyNode(entryPersonId ? [entryPersonId] : [], entryPersonId, relationBadge),
        attachedFamilies: [],
      }
    }

    // Each person occupies one adult block. Its primary and later marriages
    // contribute their own children, but share the focal person's card.
    const focalAdult = entryPersonId ?? family.adults.find(id => isPersonId(id) && Boolean(data.people[id]))
    const attachedFamilies = [family]
    globalVisited.add(familyId)
    for (const extra of adultFamilyMap.get(focalAdult ?? '') ?? []) {
      if (globalVisited.has(extra.id)) continue
      globalVisited.add(extra.id)
      attachedFamilies.push(extra)
    }

    const adults: string[] = []
    const seenAdults = new Set<string>()
    for (const attached of attachedFamilies) {
      for (const id of attached.adults) {
        if (!isPersonId(id) || !data.people[id] || seenAdults.has(id)) continue
        seenAdults.add(id)
        adults.push(id)
      }
    }

    const branchMode = resolveFamilyBranchMode(data, familyId, childPersonIds)
    const node = emptyNode(adults, entryPersonId, relationBadge)
    node.branchMode = branchMode
    node.outMarriageEntryPersonId = branchMode === 'married-out' ? entryPersonId : undefined
    node.inLawAdultIds =
      branchMode === 'married-out' || branchMode === 'uxorilocal' ? adults.filter(id => id !== entryPersonId) : []

    return { node, attachedFamilies, focalAdult }
  }

  interface PendingSlot {
    childId: string
    attachedId: string
    groupChildren: TreeNode[]
    nodeChildren: TreeNode[]
    slotIndex: number
    nodeSlotIndex: number
  }

  const root = initNode(rootFamilyId, rootEntryPersonId, rootRelationBadge)
  const stack: PendingSlot[] = []

  function enqueueAttached(node: TreeNode, attachedFamilies: FamilyUnit[], focalAdult?: string) {
    const slots: PendingSlot[] = []
    for (let groupIndex = 0; groupIndex < attachedFamilies.length; groupIndex += 1) {
      const attached = attachedFamilies[groupIndex]
      const spouseIds = attached.adults.filter(id => id !== focalAdult && Boolean(data.people[id]))
      const groupChildren: TreeNode[] = new Array(attached.children.length)
      const baseNodeIndex = node.children.length
      node.children.length += attached.children.length
      node.marriageGroups.push({
        spouseIds,
        children: groupChildren,
        isRemarried: groupIndex > 0 || spouseIds.some(id => attached.adultRelations?.[id] === 'remarried'),
      })
      for (let i = 0; i < attached.children.length; i += 1) {
        slots.push({
          childId: attached.children[i],
          attachedId: attached.id,
          groupChildren,
          nodeChildren: node.children,
          slotIndex: i,
          nodeSlotIndex: baseNodeIndex + i,
        })
      }
    }
    // Push in reverse so stack pop preserves exact left-to-right DFS order.
    for (let i = slots.length - 1; i >= 0; i -= 1) {
      stack.push(slots[i])
    }
  }

  enqueueAttached(root.node, root.attachedFamilies, root.focalAdult)

  while (stack.length > 0) {
    const slot = stack.pop()
    if (!slot) continue
    const isPrimary = resolvePrimaryParentFamilyId(slot.childId, data, childFamiliesMap) === slot.attachedId
    const badge = resolveChildRelationBadge(slot.childId, slot.attachedId, data, isPrimary, childFamiliesMap)
    const childFamily = isPrimary
      ? adultFamilyMap.get(slot.childId)?.find(candidate => !globalVisited.has(candidate.id))
      : undefined
    if (childFamily) {
      const built = initNode(childFamily.id, slot.childId, badge)
      slot.groupChildren[slot.slotIndex] = built.node
      slot.nodeChildren[slot.nodeSlotIndex] = built.node
      enqueueAttached(built.node, built.attachedFamilies, built.focalAdult)
    } else {
      const leaf = emptyNode([slot.childId], slot.childId, badge)
      slot.groupChildren[slot.slotIndex] = leaf
      slot.nodeChildren[slot.nodeSlotIndex] = leaf
    }
  }

  return root.node
}

// A contour records the left and right card edges at each relative generation.
// Siblings only need space where their generations overlap, so shallow branches
// can tuck under deeper ones without any cards intersecting.
function measureNodeModern(node: TreeNode, settings: PublicationSettings): number {
  const { width: cardWidth, height: cardHeight, partnerGap } = getCardDimensions(settings)
  node.adultBlockWidth = node.adults.length * cardWidth + Math.max(0, node.adults.length - 1) * partnerGap
  const entryIndex = node.entryPersonId ? node.adults.indexOf(node.entryPersonId) : -1
  node.adultAnchorOffset =
    entryIndex >= 0 ? entryIndex * (cardWidth + partnerGap) + cardWidth / 2 : node.adultBlockWidth / 2

  if (node.children.length === 0) {
    node.leftContour = [-node.adultAnchorOffset]
    node.rightContour = [node.adultBlockWidth - node.adultAnchorOffset]
    node.width = node.adultBlockWidth
    node.height = cardHeight
    return 1
  }

  let maxGenerations = 0
  let maxChildHeight = 0
  for (const child of node.children) {
    maxGenerations = Math.max(maxGenerations, measureNodeModern(child, settings))
    maxChildHeight = Math.max(maxChildHeight, child.height)
  }

  const offsets = [0]
  const left = [...node.children[0].leftContour]
  const right = [...node.children[0].rightContour]
  for (const child of node.children.slice(1)) {
    let shift = 0
    for (let depth = 0; depth < Math.min(right.length, child.leftContour.length); depth += 1) {
      shift = Math.max(shift, right[depth] + settings.siblingGap - child.leftContour[depth])
    }
    offsets.push(shift)
    for (let depth = 0; depth < child.leftContour.length; depth += 1) {
      const childLeft = child.leftContour[depth] + shift
      const childRight = child.rightContour[depth] + shift
      if (depth < left.length) {
        left[depth] = Math.min(left[depth], childLeft)
        right[depth] = Math.max(right[depth], childRight)
      } else {
        left.push(childLeft)
        right.push(childRight)
      }
    }
  }

  const adultCenter = node.adultBlockWidth / 2 - node.adultAnchorOffset
  const childCenter = (offsets[0] + offsets[offsets.length - 1]) / 2
  const recenter = adultCenter - childCenter
  node.placements = node.children.map((child, index) => ({ child, offsetX: offsets[index] + recenter }))
  node.leftContour = [-node.adultAnchorOffset, ...left.map(edge => edge + recenter)]
  node.rightContour = [node.adultBlockWidth - node.adultAnchorOffset, ...right.map(edge => edge + recenter)]
  node.height = cardHeight + settings.generationGap + maxChildHeight
  let minX = 0
  let maxX = 0
  for (let depth = 0; depth < node.leftContour.length; depth += 1) {
    minX = Math.min(minX, node.leftContour[depth])
    maxX = Math.max(maxX, node.rightContour[depth])
  }
  node.width = maxX - minX
  return maxGenerations + 1
}

function lineageRole(node: TreeNode, adultId: string): PositionedCard['lineageRole'] {
  if (node.outMarriageEntryPersonId && adultId === node.outMarriageEntryPersonId) return 'married-out'
  if (node.branchMode === 'uxorilocal' && adultId === node.entryPersonId) return 'uxorilocal'
  if (node.inLawAdultIds.includes(adultId)) return 'in-law'
  return undefined
}

function placeAdults(
  node: TreeNode,
  startX: number,
  originY: number,
  settings: PublicationSettings,
  cards: PositionedCard[],
  lines: LineSegment[],
): void {
  const { width: cardWidth, height: cardHeight, partnerGap } = getCardDimensions(settings)
  node.adults.forEach((adultId, index) => {
    const remarriedSpouse = node.marriageGroups.some(group => group.isRemarried && group.spouseIds.includes(adultId))
    cards.push({
      personId: adultId,
      x: startX + index * (cardWidth + partnerGap),
      y: originY,
      width: cardWidth,
      height: cardHeight,
      lineageRole: lineageRole(node, adultId),
      relationBadge: adultId === node.entryPersonId ? node.relationBadge : remarriedSpouse ? '继配' : undefined,
    })
    if (index > 0) {
      const leftCardX = startX + (index - 1) * (cardWidth + partnerGap)
      lines.push({
        x1: leftCardX + cardWidth,
        y1: originY + cardHeight / 2,
        x2: startX + index * (cardWidth + partnerGap),
        y2: originY + cardHeight / 2,
        type: 'spousal',
      })
    }
  })
}

function placeNodeModern(
  node: TreeNode,
  anchorX: number,
  originY: number,
  settings: PublicationSettings,
  cards: PositionedCard[],
  lines: LineSegment[],
): void {
  const { height: cardHeight } = getCardDimensions(settings)
  const adultStartX = anchorX - node.adultAnchorOffset
  const adultCenterX = adultStartX + node.adultBlockWidth / 2
  placeAdults(node, adultStartX, originY, settings, cards, lines)
  if (node.children.length === 0) return

  const childrenY = originY + cardHeight + settings.generationGap
  const childBarY = originY + cardHeight + Math.min(48, Math.max(8, settings.generationGap * 0.5))
  const childAnchors: number[] = []
  for (const { child, offsetX } of node.placements) {
    const childAnchor = anchorX + offsetX
    placeNodeModern(child, childAnchor, childrenY, settings, cards, lines)
    childAnchors.push(childAnchor)
  }

  const parentAnchorY = node.adults.length === 2 ? originY + cardHeight / 2 : originY + cardHeight
  lines.push({ x1: adultCenterX, y1: parentAnchorY, x2: adultCenterX, y2: childBarY })
  const barStartX = Math.min(adultCenterX, ...childAnchors)
  const barEndX = Math.max(adultCenterX, ...childAnchors)
  if (barStartX !== barEndX) {
    lines.push({ x1: barStartX, y1: childBarY, x2: barEndX, y2: childBarY })
  }
  for (const childAnchor of childAnchors) {
    lines.push({ x1: childAnchor, y1: childBarY, x2: childAnchor, y2: childrenY })
  }
}

function measureNodeSu(node: TreeNode, settings: PublicationSettings): number {
  const { width: cardWidth, height: cardHeight, partnerGap } = getCardDimensions(settings)
  node.adultBlockWidth = node.adults.length * cardWidth + Math.max(0, node.adults.length - 1) * partnerGap
  if (node.children.length === 0) {
    node.width = node.adultBlockWidth
    node.height = cardHeight
    return 1
  }

  let maxGenerations = 0
  let maxWidth = node.adultBlockWidth
  let height = cardHeight + settings.siblingGap
  for (const child of node.children) {
    maxGenerations = Math.max(maxGenerations, measureNodeSu(child, settings))
    maxWidth = Math.max(maxWidth, cardWidth * 0.75 + child.width)
    height += child.height + settings.siblingGap
  }
  node.width = maxWidth
  node.height = height
  return maxGenerations + 1
}

function placeNodeSu(
  node: TreeNode,
  startX: number,
  startY: number,
  settings: PublicationSettings,
  cards: PositionedCard[],
  lines: LineSegment[],
): void {
  const { width: cardWidth, height: cardHeight } = getCardDimensions(settings)
  const parentAnchorX = startX + cardWidth / 2
  placeAdults(node, startX, startY, settings, cards, lines)
  let currentY = startY + cardHeight + settings.siblingGap
  let previousSpineY = startY + cardHeight

  for (const child of node.children) {
    const childX = startX + cardWidth * 0.75
    placeNodeSu(child, childX, currentY, settings, cards, lines)
    const childMidY = currentY + cardHeight / 2
    lines.push({ x1: parentAnchorX, y1: previousSpineY, x2: parentAnchorX, y2: childMidY })
    lines.push({ x1: parentAnchorX, y1: childMidY, x2: childX, y2: childMidY })
    previousSpineY = childMidY
    currentY += child.height + settings.siblingGap
  }
}

function finiteOr(value: number, fallback: number, min = 0): number {
  return Number.isFinite(value) ? Math.max(min, value) : fallback
}

function sanitizeLayoutSettings(raw: PublicationSettings): PublicationSettings {
  const base = unwrapRaw(raw)
  // 只订阅影响几何布局的字段；缩放、阴影等视觉设置不应使整张族谱重新布局。
  return {
    ...base,
    paper: raw.paper,
    layoutMode: raw.layoutMode,
    showCard: raw.showCard,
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
  const adultFamilyMap = buildAdultFamilyMap(data)
  const { childPersonIds, childFamiliesMap } = buildChildFamiliesMap(data.families)
  const rootFamilyId = data.families[data.focusFamilyId] ? data.focusFamilyId : Object.keys(data.families)[0]
  const tree = buildTreeNode(rootFamilyId, data, adultFamilyMap, childPersonIds, childFamiliesMap, new Set())

  let width: number
  let generations: number
  if (settings.layoutMode === 'su') {
    generations = measureNodeSu(tree, settings)
    width = tree.width + settings.paddingX * 2
    placeNodeSu(tree, settings.paddingX, settings.paddingY, settings, cards, lines)
  } else {
    generations = measureNodeModern(tree, settings)
    let minX = 0
    let maxX = 0
    for (let depth = 0; depth < tree.leftContour.length; depth += 1) {
      minX = Math.min(minX, tree.leftContour[depth])
      maxX = Math.max(maxX, tree.rightContour[depth])
    }
    width = maxX - minX + settings.paddingX * 2
    placeNodeModern(tree, settings.paddingX - minX, settings.paddingY, settings, cards, lines)
  }
  const height = tree.height + settings.paddingY * 2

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
