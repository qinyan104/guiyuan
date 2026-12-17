<script setup lang="ts">
import { ref, computed, onBeforeUnmount, onMounted, watch } from 'vue'
import { useRoute } from 'vue-router'
import { AlertTriangle, Clock, Download, GitBranch, Link2Off, Loader2, Maximize2, Minus, Plus } from 'lucide-vue-next'
import DarkModeToggle from '../components/DarkModeToggle.vue'
import { getSharePublication, getShareMeta, getSharePhotoUrl } from '../api/share'
import { getUserErrorMessage } from '../api/http'
import { usePublicationState } from '../composables/usePublicationState'
import { defaultSettings } from '../data/sampleFamily'
import { layoutPublication } from '../lib/layout'
import { createLayoutWorkerClient } from '../lib/layoutWorkerClient'
import { useUiStore } from '../stores/ui'
import {
  createStandalonePublicationSvg,
  rasterizeSvgToPngBlob,
  serializeSvg,
} from '../features/export/publicationExport'
import BaseButton from '../components/BaseButton.vue'
import PublicationCanvas from '../components/PublicationCanvas.vue'
import type { PublicationData, PublicationSettings } from '../types/family'

const route = useRoute()
const uiStore = useUiStore()
const token = computed(() => route.params.token as string)

const loading = ref(true)
const error = ref<string | null>(null)
const errorCode = ref<number | null>(null)
const meta = ref<{ title?: string; subtitle?: string; expiresAt?: string; allowExport?: boolean } | null>(null)
const exportingKind = ref<'png' | 'svg' | null>(null)
const exportNotice = ref<string | null>(null)

const DEFAULT_SETTINGS: PublicationSettings = { ...defaultSettings }

const EMPTY_PUBLICATION: PublicationData = {
  title: '',
  subtitle: '',
  focusFamilyId: '',
  people: {},
  families: {},
}

const pub = usePublicationState(EMPTY_PUBLICATION, DEFAULT_SETTINGS)
const layout = computed(() => pub.layout.value)
const panX = ref(0)
const panY = ref(0)
const canvasRef = ref<InstanceType<typeof PublicationCanvas> | null>(null)

const zoomPercent = computed(() => `${Math.round((pub.settings.zoom || 1) * 100)}%`)

const infoItems = computed(() => {
  const info = pub.publication.info
  if (!info) return []
  return [info.ancestralOrigin, info.hallName, info.familyMotto].filter((v): v is string => Boolean(v?.trim()))
})

let loadGeneration = 0
let layoutApplyRafId: number | null = null
const layoutWorker = createLayoutWorkerClient()

function cancelLayoutApply() {
  if (layoutApplyRafId !== null) {
    cancelAnimationFrame(layoutApplyRafId)
    layoutApplyRafId = null
  }
}

async function load() {
  const myGeneration = ++loadGeneration
  cancelLayoutApply()
  loading.value = true
  error.value = null
  errorCode.value = null
  exportNotice.value = null
  try {
    const currentToken = token.value
    const [data, metaData] = await Promise.all([getSharePublication(currentToken), getShareMeta(currentToken)])
    if (myGeneration !== loadGeneration) return
    meta.value = metaData
    const publicationData = data.publication as PublicationData
    const settingsData = { ...DEFAULT_SETTINGS, ...(data.settings || {}) } as PublicationSettings

    for (const person of Object.values(publicationData.people ?? {})) {
      if (person.avatarUrl && person.avatarUrl.startsWith('/api/photos/')) {
        const photoId = person.avatarUrl.split('/').pop()
        if (photoId) {
          person.avatarUrl = getSharePhotoUrl(currentToken, Number(photoId))
        }
      }
    }

    const layoutPromise = layoutWorker.calculate(publicationData, settingsData)
    pub.replaceReactiveObject(pub.publication, publicationData)
    pub.replaceReactiveObject(pub.settings, settingsData)
    pub.selectedPersonId.value = pub.getDefaultSelectedPersonId(publicationData)
    pub.beginLayoutCalculation()
    const calculatedLayout = await layoutPromise
    if (myGeneration !== loadGeneration) return
    // 先让外壳完成首帧绘制，再应用大谱几何，避免返回消息与整棵子树的渲染落进同一个长任务。
    layoutApplyRafId = requestAnimationFrame(() => {
      layoutApplyRafId = null
      if (myGeneration !== loadGeneration) return
      pub.applyCalculatedLayout(calculatedLayout)
    })
  } catch (err: unknown) {
    if (myGeneration !== loadGeneration) return
    const status =
      typeof err === 'object' && err !== null && 'response' in err
        ? (err as { response?: { status?: number } }).response?.status
        : undefined
    errorCode.value = status ?? null
    if (status === 404) {
      error.value = '分享链接不存在或已失效。'
    } else if (status === 410) {
      error.value = '分享链接已过期或已被撤销。'
    } else {
      error.value = getUserErrorMessage(err, '加载失败，请稍后重试。')
    }
  } finally {
    if (myGeneration === loadGeneration) {
      loading.value = false
    }
  }
}

onMounted(load)
onBeforeUnmount(() => {
  layoutWorker.cancel()
  cancelLayoutApply()
})
watch(token, load)

function handleSelectPerson(personId: string) {
  pub.selectedPersonId.value = personId
}

function handleUpdateZoom(nextZoom: number) {
  pub.settings.zoom = Math.min(2, Math.max(0.2, Number(nextZoom.toFixed(2))))
}

function zoomOut() {
  handleUpdateZoom((pub.settings.zoom || 1) - 0.1)
}

function zoomIn() {
  handleUpdateZoom((pub.settings.zoom || 1) + 0.1)
}

function fitToView() {
  canvasRef.value?.resetView?.()
}

function sanitizeFileName(raw: string): string {
  return raw.replace(/[\\/:*?"<>|]/g, '-').trim() || '归源族谱分享'
}

function triggerDownload(fileName: string, blob: Blob) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 0)
}

async function handleExport(kind: 'png' | 'svg') {
  if (exportingKind.value || !meta.value?.allowExport) return
  exportingKind.value = kind
  exportNotice.value = null
  try {
    await canvasRef.value?.prepareForExport?.()
    const svgElement = canvasRef.value?.getSvgElement?.()
    const exportLayout =
      kind === 'png' ? layoutPublication(pub.publication, { ...pub.settings, zoom: 1 }) : layout.value
    if (!svgElement || exportLayout.cards.length === 0 || exportLayout.width <= 0 || exportLayout.height <= 0) {
      exportNotice.value = '当前画布暂无可导出内容'
      return
    }
    const title = (pub.publication.title ?? '').trim() || '归源族谱分享'
    const standaloneSvg = await createStandalonePublicationSvg({
      svgElement,
      layout: exportLayout,
      title,
      theme: uiStore.currentTheme,
    })
    if (kind === 'svg') {
      const markup = serializeSvg(standaloneSvg)
      triggerDownload(`${sanitizeFileName(title)}.svg`, new Blob([markup], { type: 'image/svg+xml;charset=utf-8' }))
    } else {
      const blob = await rasterizeSvgToPngBlob(standaloneSvg, exportLayout, { quality: 'hd' })
      triggerDownload(`${sanitizeFileName(title)}.png`, blob)
    }
  } catch (err: unknown) {
    exportNotice.value = getUserErrorMessage(err, `导出 ${kind.toUpperCase()} 失败`)
  } finally {
    canvasRef.value?.releaseExportLock?.()
    exportingKind.value = null
  }
}
</script>

<template>
  <div class="flex h-dvh w-screen flex-col overflow-hidden bg-background text-foreground">
    <!-- Loading -->
    <div v-if="loading" class="flex flex-1 flex-col items-center justify-center gap-3 text-sm text-muted-foreground">
      <Loader2 class="size-7 animate-spin text-foreground" />
      <p class="m-0">正在加载族谱...</p>
    </div>

    <!-- Error -->
    <div v-else-if="error" class="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
      <div class="flex size-12 items-center justify-center rounded-xl border border-border bg-muted/50 text-muted-foreground">
        <Link2Off v-if="errorCode === 404" class="size-5" />
        <Clock v-else-if="errorCode === 410" class="size-5" />
        <AlertTriangle v-else class="size-5 text-destructive" />
      </div>
      <h2 class="m-0 text-base font-semibold text-foreground">
        {{ errorCode === 404 ? '链接无效' : errorCode === 410 ? '链接已失效' : '加载失败' }}
      </h2>
      <p class="m-0 max-w-sm text-xs leading-relaxed text-muted-foreground">{{ error }}</p>
    </div>

    <!-- Content -->
    <template v-else>
      <header class="z-10 flex min-h-12 items-center justify-between gap-4 border-b border-border bg-card/95 px-4 py-2 backdrop-blur-md sm:px-5">
        <div class="flex min-w-0 flex-col gap-0.5">
          <div class="flex min-w-0 items-baseline gap-2">
            <h1 class="m-0 truncate text-sm font-semibold text-foreground sm:text-base">
              {{ pub.publication.title || '未命名族谱' }}
            </h1>
            <span v-if="pub.publication.subtitle" class="hidden truncate text-xs text-muted-foreground sm:inline">
              {{ pub.publication.subtitle }}
            </span>
          </div>
          <div v-if="infoItems.length > 0" class="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
            <span v-for="(item, index) in infoItems" :key="item">
              <span v-if="index > 0" class="mr-2 opacity-40">·</span>{{ item }}
            </span>
          </div>
        </div>

        <div class="flex shrink-0 items-center gap-1.5">
          <template v-if="meta?.allowExport">
            <BaseButton
              variant="secondary"
              size="sm"
              :disabled="exportingKind !== null"
              data-testid="share-export-png"
              @click="handleExport('png')"
            >
              <Loader2 v-if="exportingKind === 'png'" class="size-3.5 animate-spin" />
              <Download v-else class="size-3.5" />
              <span>导出 PNG</span>
            </BaseButton>
            <BaseButton
              variant="secondary"
              size="sm"
              :disabled="exportingKind !== null"
              data-testid="share-export-svg"
              @click="handleExport('svg')"
            >
              <Loader2 v-if="exportingKind === 'svg'" class="size-3.5 animate-spin" />
              <GitBranch v-else class="size-3.5" />
              <span>导出 SVG</span>
            </BaseButton>
          </template>
          <DarkModeToggle />
        </div>
      </header>

      <div class="relative flex-1 overflow-hidden">
        <div
          v-if="exportNotice"
          class="pointer-events-none absolute top-3 left-1/2 z-20 -translate-x-1/2 rounded-lg border border-border bg-card/95 px-3 py-1.5 text-xs text-destructive shadow-sm backdrop-blur-md"
        >
          {{ exportNotice }}
        </div>

        <PublicationCanvas
          ref="canvasRef"
          :publication="pub.publication"
          :settings="pub.settings"
          :layout="layout"
          :selectedPersonId="pub.selectedPersonId.value"
          :panX="panX"
          :panY="panY"
          @select-person="handleSelectPerson"
          @update-zoom="handleUpdateZoom"
          @update:pan-x="panX = $event"
          @update:pan-y="panY = $event"
        />

        <!-- Bottom-Right Slim Zoom Dock -->
        <div
          class="absolute right-4 bottom-4 z-10 inline-flex h-9 items-center gap-0.5 rounded-xl border border-border bg-card/95 px-1 shadow-sm backdrop-blur-md"
          role="toolbar"
          aria-label="画布缩放"
        >
          <button
            type="button"
            class="inline-flex size-7 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            title="缩小"
            aria-label="缩小"
            @click="zoomOut"
          >
            <Minus class="size-3.5" />
          </button>
          <span class="min-w-11 select-none text-center text-xs font-medium tabular-nums text-foreground">
            {{ zoomPercent }}
          </span>
          <button
            type="button"
            class="inline-flex size-7 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            title="放大"
            aria-label="放大"
            @click="zoomIn"
          >
            <Plus class="size-3.5" />
          </button>
          <span class="mx-0.5 h-4 w-px bg-border" aria-hidden="true" />
          <button
            type="button"
            class="inline-flex size-7 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            title="适应画布"
            aria-label="适应画布"
            @click="fitToView"
          >
            <Maximize2 class="size-3.5" />
          </button>
        </div>
      </div>

      <footer class="flex items-center justify-center gap-2 border-t border-border bg-card/95 px-4 py-1.5 text-[11px] text-muted-foreground">
        <span>共 {{ pub.totalPeople }} 人</span>
        <span v-if="meta?.expiresAt">· 有效期至 {{ new Date(meta.expiresAt).toLocaleDateString() }}</span>
      </footer>
    </template>
  </div>
</template>
