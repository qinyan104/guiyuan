<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import PersonCardSvg from '../components/PersonCardSvg.vue'
import { getBuiltinSampleById } from '../data/builtinDynastySamples'
import { defaultSettings } from '../data/sampleFamily'
import { layoutPublication } from '../lib/layout'
import { rasterizeCards, type CardTexture } from './cardRaster'

const params = new URLSearchParams(window.location.search)
const sampleId = params.get('sample') || 'ming'
const mode = params.get('mode') === 'svg' ? 'svg' : 'canvas'
const textScale = Number(params.get('scale')) || 1.5
const showHud = params.get('hud') !== '0'

const sample = getBuiltinSampleById(sampleId)
if (!sample) throw new Error(`未找到范本：${sampleId}`)

const publication = sample.publication
const settings = defaultSettings
const layout = layoutPublication(publication, settings)

const viewportRef = ref<HTMLDivElement | null>(null)
const canvasRef = ref<HTMLCanvasElement | null>(null)
const sourceSvgRef = ref<SVGSVGElement | null>(null)
let textures = new Map<string, CardTexture>()
const statusText = ref('准备纹理')
const loadMs = ref(0)
const isReady = ref(false)

let viewportWidth = 1280
let viewportHeight = 800
let panX = 0
let panY = 0
let zoom = settings.zoom
let drawRaf = 0
let lineColor = '#000000'
let dragging = false
let dragPointerId: number | null = null
let dragStartClientX = 0
let dragStartClientY = 0
let dragStartPanX = 0
let dragStartPanY = 0

const referenceStyle = ref<Record<string, string>>({})

function syncReferenceStyle() {
  if (mode !== 'svg') return
  referenceStyle.value = {
    transform: `translate(${viewportWidth / 2 + panX}px, ${viewportHeight / 2 + panY}px) scale(${zoom}) translate(${-layout.width / 2}px, ${-layout.height / 2}px)`,
  }
  viewportRef.value?.style.setProperty('--prototype-zoom', String(zoom))
}

function resetView() {
  if (!layout.cards.length) {
    panX = 0
    panY = 0
    return
  }
  const focusFamily = publication.families[publication.focusFamilyId]
  const rootPersonId = focusFamily?.adults.find(adultId => Boolean(adultId))
  const rootCard =
    (rootPersonId ? layout.cards.find(card => card.personId === rootPersonId) : undefined) ??
    layout.cards.reduce((min, card) => {
      if (card.y !== min.y) return card.y < min.y ? card : min
      return card.x < min.x ? card : min
    })
  const cx = rootCard.x + rootCard.width / 2
  const cy = rootCard.y + rootCard.height / 2
  panX = (layout.width / 2 - cx) * zoom
  panY = (layout.height / 2 - cy) * zoom
}

function resizeCanvas() {
  const viewport = viewportRef.value
  const canvas = canvasRef.value
  if (!viewport || !canvas) return
  const rect = viewport.getBoundingClientRect()
  viewportWidth = rect.width
  viewportHeight = rect.height
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  canvas.width = Math.max(1, Math.round(rect.width * dpr))
  canvas.height = Math.max(1, Math.round(rect.height * dpr))
  canvas.style.width = `${rect.width}px`
  canvas.style.height = `${rect.height}px`
  const viewportStyles = getComputedStyle(viewport)
  lineColor =
    viewportStyles.getPropertyValue('--tree-line-color').trim() ||
    viewportStyles.getPropertyValue('--color-tree-line').trim() ||
    '#000000'
  syncReferenceStyle()
}

function drawLines(ctx: CanvasRenderingContext2D, color: string) {
  for (const line of layout.lines) {
    ctx.beginPath()
    ctx.moveTo(line.x1, line.y1)
    ctx.lineTo(line.x2, line.y2)
    ctx.strokeStyle = color
    ctx.lineWidth = line.type === 'spousal' ? 2.2 : 2.6
    ctx.lineCap = line.type === 'spousal' ? 'butt' : 'round'
    ctx.lineJoin = 'miter'
    ctx.stroke()
  }
}

function draw() {
  drawRaf = 0
  const canvas = canvasRef.value
  if (!canvas || mode !== 'canvas') return
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const dpr = canvas.width / Math.max(1, viewportWidth)
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, viewportWidth, viewportHeight)

  ctx.save()
  ctx.translate(viewportWidth / 2 + panX, viewportHeight / 2 + panY)
  ctx.scale(zoom, zoom)
  ctx.translate(-layout.width / 2, -layout.height / 2)
  drawLines(ctx, lineColor)

  for (const card of layout.cards) {
    const texture = textures.get(card.personId)
    if (!texture) continue
    ctx.drawImage(texture.image, texture.x, texture.y, texture.width, texture.height)
  }
  ctx.restore()
}

function scheduleDraw() {
  if (drawRaf) return
  drawRaf = requestAnimationFrame(draw)
}

function handleWheel(event: WheelEvent) {
  event.preventDefault()
  const viewport = viewportRef.value
  if (!viewport) return
  const rect = viewport.getBoundingClientRect()
  const pointerX = event.clientX - rect.left
  const pointerY = event.clientY - rect.top
  const factor = Math.exp(-event.deltaY * 0.0016)
  const nextZoom = Math.min(1.35, Math.max(0.1, Number((zoom * factor).toFixed(2))))
  if (nextZoom === zoom) return
  const worldX = layout.width / 2 + (pointerX - viewportWidth / 2 - panX) / zoom
  const worldY = layout.height / 2 + (pointerY - viewportHeight / 2 - panY) / zoom
  panX = pointerX - viewportWidth / 2 - (worldX - layout.width / 2) * nextZoom
  panY = pointerY - viewportHeight / 2 - (worldY - layout.height / 2) * nextZoom
  zoom = nextZoom
  syncReferenceStyle()
  scheduleDraw()
}

function handlePointerDown(event: PointerEvent) {
  if (event.button !== 0) return
  dragging = true
  dragPointerId = event.pointerId
  dragStartClientX = event.clientX
  dragStartClientY = event.clientY
  dragStartPanX = panX
  dragStartPanY = panY
  viewportRef.value?.setPointerCapture(event.pointerId)
}

function handlePointerMove(event: PointerEvent) {
  if (!dragging || event.pointerId !== dragPointerId) return
  panX = dragStartPanX + event.clientX - dragStartClientX
  panY = dragStartPanY + event.clientY - dragStartClientY
  syncReferenceStyle()
  scheduleDraw()
}

function handlePointerUp(event: PointerEvent) {
  if (event.pointerId !== dragPointerId) return
  dragging = false
  dragPointerId = null
  viewportRef.value?.releasePointerCapture(event.pointerId)
}

let resizeObserver: ResizeObserver | undefined

onMounted(async () => {
  resizeCanvas()
  resetView()
  syncReferenceStyle()
  if (mode === 'svg') {
    isReady.value = true
    statusText.value = 'SVG 参考层'
    return
  }

  await nextTick()
  await document.fonts.ready
  const startedAt = performance.now()
  try {
    const sourceSvg = sourceSvgRef.value
    if (!sourceSvg) throw new Error('参考 SVG 未挂载')
    textures = await rasterizeCards(sourceSvg, layout.cards, settings, textScale)
    loadMs.value = Math.round(performance.now() - startedAt)
    isReady.value = true
    statusText.value = `${textures.size} 张纹理 · ${loadMs.value}ms`
    draw()
  } catch (error) {
    statusText.value = `纹理失败：${error instanceof Error ? error.message : String(error)}`
  }

  resizeObserver = new ResizeObserver(() => {
    resizeCanvas()
    scheduleDraw()
  })
  if (viewportRef.value) resizeObserver.observe(viewportRef.value)
  window.addEventListener('resize', resizeCanvas)
})

onBeforeUnmount(() => {
  if (drawRaf) cancelAnimationFrame(drawRaf)
  resizeObserver?.disconnect()
  window.removeEventListener('resize', resizeCanvas)
})
</script>

<template>
  <div
    ref="viewportRef"
    class="canvas-viewport prototype-viewport"
    :data-ready="isReady ? '1' : '0'"
    @wheel="handleWheel"
    @pointerdown="handlePointerDown"
    @pointermove="handlePointerMove"
    @pointerup="handlePointerUp"
    @pointercancel="handlePointerUp"
  >
    <div class="prototype-grid" aria-hidden="true" />
    <canvas v-show="mode === 'canvas'" ref="canvasRef" class="prototype-canvas" />
    <div
      class="prototype-svg-layer"
      :class="{ 'prototype-svg-layer--visible': mode === 'svg' }"
      :style="referenceStyle"
      aria-hidden="true"
    >
      <svg
        ref="sourceSvgRef"
        class="publication-svg prototype-source-svg"
        xmlns="http://www.w3.org/2000/svg"
        :width="layout.width"
        :height="layout.height"
        :style="{ width: `${layout.width}px`, height: `${layout.height}px` }"
        :viewBox="`0 0 ${layout.width} ${layout.height}`"
      >
        <g class="tree-lines">
          <path
            v-for="(line, index) in layout.lines"
            :key="index"
            :d="`M${line.x1} ${line.y1}L${line.x2} ${line.y2}`"
            :stroke-width="line.type === 'spousal' ? 2.2 : 2.6"
            :stroke-linecap="line.type === 'spousal' ? 'butt' : 'round'"
          />
        </g>
        <PersonCardSvg
          v-for="card in layout.cards"
          :key="card.personId"
          :person="publication.people[card.personId]"
          :card="card"
          :settings="settings"
          :selected="false"
          :hasShadow="settings.cardShadowOpacity > 0"
        />
      </svg>
    </div>
    <div v-if="showHud" class="prototype-hud">
      <span>{{ sample.label }}</span>
      <span>{{ mode }}</span>
      <span data-testid="prototype-status">{{ isReady ? statusText : '加载中…' }}</span>
    </div>
  </div>
</template>

<style scoped>
.prototype-viewport {
  position: fixed;
  inset: 0;
  overflow: hidden;
  touch-action: none;
  background: var(--canvas-bg);
}

.prototype-grid {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background:
    linear-gradient(var(--canvas-grid-color) 1px, transparent 1px),
    linear-gradient(90deg, var(--canvas-grid-color) 1px, transparent 1px);
  background-size: 44px 44px, 44px 44px;
  background-position: 50% 50%;
}

.prototype-canvas {
  position: absolute;
  inset: 0;
  display: block;
  pointer-events: none;
}

.prototype-svg-layer {
  position: absolute;
  left: 0;
  top: 0;
  visibility: hidden;
  pointer-events: none;
  transform-origin: 0 0;
}

.prototype-svg-layer--visible {
  visibility: visible;
}

.prototype-source-svg {
  display: block;
  max-width: none;
  overflow: visible;
}

.prototype-source-svg :deep(.tree-lines path) {
  fill: none;
  stroke: var(--tree-line-color, var(--color-tree-line));
}

.prototype-hud {
  position: absolute;
  left: 14px;
  bottom: 14px;
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  padding: 8px 12px;
  border-radius: var(--radius-md);
  font-size: 12px;
  background: color-mix(in srgb, var(--bg-panel) 88%, transparent);
  color: var(--text-secondary);
  pointer-events: none;
}
</style>
