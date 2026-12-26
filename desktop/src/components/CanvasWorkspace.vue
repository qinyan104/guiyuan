<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { layoutPublication, type PublicationData, type PublicationSettings } from '@guiyuan/core'

const props = defineProps<{
  publicationId: string
  publication: PublicationData
  settings: PublicationSettings
  selectedPersonId: string | null
  canUndo: boolean
  canRedo: boolean
}>()

const emit = defineEmits<{
  select: [personId: string]
  undo: []
  redo: []
}>()

const layout = computed(() => layoutPublication(props.publication, props.settings))

const zoom = ref(0.85)
const panX = ref(60)
const panY = ref(60)
const dragging = ref(false)
const dragStart = ref({ x: 0, y: 0 })

function storageKey(id: string): string {
  return `guiyuan_desktop_viewport_${id}`
}

function loadViewport(id: string) {
  try {
    const raw = localStorage.getItem(storageKey(id))
    if (!raw) {
      zoom.value = 0.85
      panX.value = 60
      panY.value = 60
      return
    }
    const parsed = JSON.parse(raw) as { zoom?: number; panX?: number; panY?: number }
    zoom.value = Number.isFinite(parsed.zoom) ? Math.min(2.2, Math.max(0.25, parsed.zoom!)) : 0.85
    panX.value = Number.isFinite(parsed.panX) ? parsed.panX! : 60
    panY.value = Number.isFinite(parsed.panY) ? parsed.panY! : 60
  } catch {
    zoom.value = 0.85
    panX.value = 60
    panY.value = 60
  }
}

function persistViewport() {
  try {
    localStorage.setItem(
      storageKey(props.publicationId),
      JSON.stringify({ zoom: zoom.value, panX: panX.value, panY: panY.value }),
    )
  } catch {
    // Ignore storage quota issues.
  }
}

watch(() => props.publicationId, id => loadViewport(id), { immediate: true })
onMounted(() => loadViewport(props.publicationId))

function handleWheel(event: WheelEvent) {
  event.preventDefault()
  const factor = event.deltaY < 0 ? 1.1 : 0.9
  zoom.value = Math.min(2.2, Math.max(0.25, Number((zoom.value * factor).toFixed(3))))
  persistViewport()
}

function handleMouseDown(event: MouseEvent) {
  if ((event.target as HTMLElement)?.closest('[data-person-card]')) return
  dragging.value = true
  dragStart.value = { x: event.clientX - panX.value, y: event.clientY - panY.value }
}

function handleMouseMove(event: MouseEvent) {
  if (!dragging.value) return
  panX.value = event.clientX - dragStart.value.x
  panY.value = event.clientY - dragStart.value.y
}

function handleMouseUp() {
  if (!dragging.value) return
  dragging.value = false
  persistViewport()
}

function zoomBy(delta: number) {
  zoom.value = Math.min(2.2, Math.max(0.25, Number((zoom.value + delta).toFixed(2))))
  persistViewport()
}

function resetView() {
  zoom.value = 0.85
  panX.value = 60
  panY.value = 60
  persistViewport()
}
</script>

<template>
  <div
    class="canvas-stage"
    @wheel="handleWheel"
    @mousedown="handleMouseDown"
    @mousemove="handleMouseMove"
    @mouseup="handleMouseUp"
    @mouseleave="handleMouseUp"
  >
    <div class="canvas-toolbar">
      <button class="btn" type="button" :disabled="!canUndo" title="撤销 (Ctrl+Z)" @click="emit('undo')">
        撤销
      </button>
      <button class="btn" type="button" :disabled="!canRedo" title="重做 (Ctrl+Y)" @click="emit('redo')">
        重做
      </button>
      <span class="toolbar-sep" />
      <button class="btn" type="button" @click="zoomBy(-0.15)">-</button>
      <span class="zoom-label">{{ Math.round(zoom * 100) }}%</span>
      <button class="btn" type="button" @click="zoomBy(0.15)">+</button>
      <button class="btn" type="button" @click="resetView">复位</button>
      <span class="toolbar-meta">{{ layout.displayedPeople }} 人 · {{ layout.generationCount }} 世</span>
    </div>

    <div
      class="canvas-transform"
      :style="{ transform: `translate(${panX}px, ${panY}px) scale(${zoom})` }"
    >
      <svg
        :width="Math.max(layout.width, 640)"
        :height="Math.max(layout.height, 420)"
        class="tree-svg"
      >
        <g>
          <line
            v-for="(line, idx) in layout.lines"
            :key="idx"
            :x1="line.x1"
            :y1="line.y1"
            :x2="line.x2"
            :y2="line.y2"
            :stroke="line.type === 'spousal' ? 'var(--text-muted)' : 'var(--border)'"
            :stroke-width="line.type === 'spousal' ? 2 : 1.75"
            stroke-linecap="round"
          />
        </g>

        <g
          v-for="card in layout.cards"
          :key="card.personId"
          :transform="`translate(${card.x}, ${card.y})`"
          data-person-card="true"
          class="card-group"
          @click.stop="emit('select', card.personId)"
        >
          <rect
            :width="card.width"
            :height="card.height"
            rx="12"
            fill="var(--surface)"
            :stroke="selectedPersonId === card.personId ? 'var(--primary)' : 'var(--border)'"
            :stroke-width="selectedPersonId === card.personId ? 2.5 : 1.5"
          />
          <rect
            :width="card.width"
            height="6"
            rx="3"
            :fill="
              publication.people[card.personId]?.gender === 'male'
                ? 'var(--accent-male)'
                : publication.people[card.personId]?.gender === 'female'
                  ? 'var(--accent-female)'
                  : 'var(--text-muted)'
            "
          />
          <text
            :x="card.width / 2"
            :y="Math.min(54, card.height * 0.34)"
            text-anchor="middle"
            font-size="16"
            font-weight="600"
            fill="var(--text)"
          >
            {{ publication.people[card.personId]?.name || '未命名' }}
          </text>
          <text
            v-if="publication.people[card.personId]?.birth || publication.people[card.personId]?.death"
            :x="card.width / 2"
            :y="Math.min(82, card.height * 0.52)"
            text-anchor="middle"
            font-size="12"
            fill="var(--text-muted)"
          >
            {{ [publication.people[card.personId]?.birth, publication.people[card.personId]?.death].filter(Boolean).join(' – ') }}
          </text>
          <text
            v-if="publication.people[card.personId]?.note"
            :x="card.width / 2"
            :y="Math.min(112, card.height * 0.72)"
            text-anchor="middle"
            font-size="11"
            fill="var(--text-muted)"
          >
            {{ (publication.people[card.personId]?.note || '').slice(0, 12) }}
          </text>
        </g>
      </svg>
    </div>
  </div>
</template>

<style scoped>
.canvas-stage {
  position: relative;
  flex: 1;
  height: 100%;
  overflow: hidden;
  background: var(--bg-subtle);
  background-image: radial-gradient(var(--border) 1px, transparent 1px);
  background-size: 20px 20px;
  cursor: grab;
  user-select: none;
}

.canvas-stage:active {
  cursor: grabbing;
}

.canvas-toolbar {
  position: absolute;
  top: 14px;
  left: 14px;
  z-index: 10;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  border-radius: 10px;
  background: color-mix(in srgb, var(--surface) 92%, transparent);
  backdrop-filter: blur(8px);
  border: 1px solid var(--border);
}

.toolbar-sep {
  width: 1px;
  height: 18px;
  background: var(--border);
  margin: 0 2px;
}

.zoom-label {
  min-width: 44px;
  text-align: center;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  color: var(--text-muted);
}

.toolbar-meta {
  margin-left: 6px;
  font-size: 12px;
  color: var(--text-muted);
}

.canvas-transform {
  transform-origin: 0 0;
  display: inline-block;
}

.tree-svg {
  overflow: visible;
}

.card-group {
  cursor: pointer;
}
</style>
