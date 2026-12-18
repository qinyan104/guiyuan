<script setup lang="ts">
import { computed, inject, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { getPublication } from '../api/publication'
import AppIcon from '../components/AppIcon.vue'
import AppSelect, { type AppSelectOption } from '../components/AppSelect.vue'
import BaseTag from '../components/BaseTag.vue'
import DarkModeToggle from '../components/DarkModeToggle.vue'
import {
  buildGujiBookFromModel,
  type GujiBorderStyle,
  type GujiFontStyle,
  type GujiPaperSize,
  type GujiPunctStyle,
} from '../features/book-editor/bookGujiHtmlExport'
import {
  buildPublicationBookModel,
  formatChineseNumber,
  type MarriedOutMode,
  type PublicationBookModel,
} from '../features/book-editor/bookModel'
import { buildModernBookPreviewHtml } from '../features/book-editor/bookModernHtmlPreview'
import { buildMarkdownFromBookModel } from '../features/book-editor/bookPublicationExport'
import {
  buildTypstFromBookModel,
  type TypstAccentStyle,
  type TypstPaperSize,
} from '../features/book-editor/bookTypstExport'
import { buildWordHtmlFromBookModel } from '../features/book-editor/bookWordExport'
import type { IconName } from '../lib/icons'
import { PUBLICATION_CONTEXT_KEY, type PublicationData } from '../types/family'

type ExportMode = 'markdown' | 'typst' | 'guji'
type TypstViewMode = 'preview' | 'source'

const tabs: { mode: ExportMode; label: string; icon: IconName }[] = [
  { mode: 'markdown', label: 'Markdown 草稿', icon: 'file-text' },
  { mode: 'typst', label: '现代谱书', icon: 'book-open' },
  { mode: 'guji', label: '古籍竖排', icon: 'book' },
]

const gujiFontTiles: { value: GujiFontStyle; label: string; title: string; fontFamily: string }[] = [
  {
    value: 'fangsong',
    label: '清刻仿宋',
    title: '聚珍仿宋瘦劲风骨，最贴近清代线装谱本',
    fontFamily: "'FangSong', 'STFangsong', '仿宋', serif",
  },
  {
    value: 'songti',
    label: '雕版宋体',
    title: '明清刻本端庄中宋，横细竖粗辨识度高',
    fontFamily: "'Songti SC', 'Noto Serif SC', 'SimSun', '宋体', serif",
  },
  {
    value: 'kaiti',
    label: '写刻楷体',
    title: '温润书卷写刻气息，适合家藏手书风格',
    fontFamily: "'KaiTi', 'STKaiti', '楷体', serif",
  },
]

const marriedOutOptions: AppSelectOption[] = [
  {
    value: 'stop-at-daughter',
    label: '仅记出嫁与子女',
    hint: '女儿记适某与所生子女，外孙及以下不续立传',
  },
  {
    value: 'appendix',
    label: '单列《外嫁支录》',
    hint: '主世系只录本宗，外嫁后裔统一收入书末附卷',
  },
  {
    value: 'inline',
    label: '同世并录（标外嫁支）',
    hint: '外嫁后裔按世次并入正文，逐条标注外嫁支',
  },
]

const marriedOutDescriptions: Record<MarriedOutMode, string> = {
  'stop-at-daughter': '女儿记「适某、生子女」，外孙及以下不续立传，保持本宗主线简洁。',
  appendix: '主世系只录本宗（含招婿支），外嫁后裔统一归入书末《外嫁支录》。',
  inline: '外嫁后裔按对应世次并入正文，并逐条标注「外嫁支」以区分脉络。',
}

const route = useRoute()
const router = useRouter()
const context = inject(PUBLICATION_CONTEXT_KEY, null)
const publicationId = computed(() => Number(route.params.publicationId))
const sampleId = computed(() => context?.sampleId?.value ?? null)
const loading = ref(true)
const loadError = ref('')
const actionError = ref('')
const message = ref('')
const publication = ref<PublicationData | null>(null)
const activeTab = ref<ExportMode>('markdown')
const marriedOutMode = ref<MarriedOutMode>('stop-at-daughter')

const MIN_ZOOM = 0.4
const MAX_ZOOM = 2.2
const ZOOM_STEP = 0.1

const typstViewMode = ref<TypstViewMode>('preview')
const typstPaper = ref<TypstPaperSize>('a4')
const typstAccent = ref<TypstAccentStyle>('vermilion')
const includeIndex = ref(true)
const modernFrame = ref<HTMLIFrameElement | null>(null)
const modernReady = ref(false)
const modernZoom = ref(1)

const gujiStyle = ref<GujiBorderStyle>('zhusilan')
const gujiFont = ref<GujiFontStyle>('fangsong')
const gujiPunct = ref<GujiPunctStyle>('zhudian')
const gujiPaper = ref<GujiPaperSize>('a4')
const showFishTail = ref(true)
const inlineJiazhu = ref(true)
const gujiFrame = ref<HTMLIFrameElement | null>(null)
const gujiReady = ref(false)
const gujiZoom = ref(1)

const isZoomablePreview = computed(
  () => activeTab.value === 'guji' || (activeTab.value === 'typst' && typstViewMode.value === 'preview'),
)
const activeZoom = computed(() => (activeTab.value === 'guji' ? gujiZoom.value : modernZoom.value))
const activeZoomPercent = computed(() => `${Math.round(activeZoom.value * 100)}%`)

let detachModernFrameListeners: (() => void) | null = null
let detachGujiFrameListeners: (() => void) | null = null

const bookResult = computed<{ model: PublicationBookModel | null; error: string }>(() => {
  if (!publication.value) return { model: null, error: '' }
  try {
    return { model: buildPublicationBookModel(publication.value, { marriedOutMode: marriedOutMode.value }), error: '' }
  } catch (e) {
    return { model: null, error: e instanceof Error ? e.message : '生成出版数据失败' }
  }
})
const bookModel = computed(() => bookResult.value.model)
const bookError = computed(() => bookResult.value.error)
const markdown = computed(() => (bookModel.value ? buildMarkdownFromBookModel(bookModel.value) : ''))
const wordHtml = computed(() =>
  bookModel.value ? buildWordHtmlFromBookModel(bookModel.value, { includeIndex: includeIndex.value }) : '',
)
const markdownPreview = computed(() => markdown.value.slice(0, 6000))
const typstOptions = computed(() => ({
  paper: typstPaper.value,
  accent: typstAccent.value,
  includeIndex: includeIndex.value,
}))
const typst = computed(() => (bookModel.value ? buildTypstFromBookModel(bookModel.value, typstOptions.value) : ''))
const typstPreview = computed(() => typst.value.slice(0, 8000))
const modernPreviewHtml = computed(() =>
  bookModel.value ? buildModernBookPreviewHtml(bookModel.value, typstOptions.value) : '',
)
const gujiBook = computed(() =>
  bookModel.value
    ? buildGujiBookFromModel(bookModel.value, {
        style: gujiStyle.value,
        font: gujiFont.value,
        punctStyle: gujiPunct.value,
        paper: gujiPaper.value,
        showFishTail: showFishTail.value,
        inlineJiazhu: inlineJiazhu.value,
      })
    : { html: '', leafCount: 0 },
)
const gujiHtml = computed(() => gujiBook.value.html)
const gujiLeafCount = computed(() => gujiBook.value.leafCount)
const peopleCount = computed(() => Object.keys(publication.value?.people ?? {}).length)
const familyCount = computed(() => Object.keys(publication.value?.families ?? {}).length)
const revisionLabel = computed(() => {
  const rev = publication.value?.revision ?? 0
  return rev > 0 ? `第${formatChineseNumber(Math.floor(rev))}修` : '初修本'
})
const colophonSummary = computed(() => {
  const base = `${peopleCount.value} 人 · ${familyCount.value} 家庭`
  if (activeTab.value === 'guji' && gujiLeafCount.value > 0) {
    return `${base} · ${gujiLeafCount.value} 叶`
  }
  return `${base} · ${revisionLabel.value}`
})
const fileName = computed(() => sanitizeFileName(bookModel.value?.title || publication.value?.title || '族谱'))
const compileCommand = computed(() => `typst compile "${fileName.value}.typ"`)

watch(
  [activeTab, marriedOutMode, gujiStyle, gujiFont, gujiPunct, gujiPaper, showFishTail, inlineJiazhu],
  () => {
    gujiReady.value = false
    actionError.value = ''
    message.value = ''
  },
  { flush: 'sync' },
)

watch(
  [activeTab, marriedOutMode, typstViewMode, typstPaper, typstAccent, includeIndex],
  () => {
    modernReady.value = false
    actionError.value = ''
    message.value = ''
  },
  { flush: 'sync' },
)

onMounted(async () => {
  if (sampleId.value && context) {
    // 上下文里的 publication 是 reactive 代理，structuredClone 会抛 DataCloneError。
    publication.value = JSON.parse(JSON.stringify(context.pub.publication)) as PublicationData
    loading.value = false
    return
  }

  try {
    publication.value = (await getPublication(publicationId.value)).publication
  } catch (e) {
    loadError.value = e instanceof Error ? e.message : '族谱数据加载失败'
  } finally {
    loading.value = false
  }
})

function clampZoom(value: number): number {
  return Math.round(Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, value)) * 100) / 100
}

function applyFrameZoom(
  frame: HTMLIFrameElement | null,
  cssVar: '--page-zoom' | '--leaf-zoom',
  nextZoom: number,
  prevZoom?: number,
) {
  try {
    const win = frame?.contentWindow
    const doc = frame?.contentDocument
    const root = doc?.documentElement
    if (!root) return
    const ratio = prevZoom && prevZoom > 0 ? nextZoom / prevZoom : 1
    const centerY = win && ratio !== 1 ? (win.scrollY + win.innerHeight / 2) * ratio - win.innerHeight / 2 : null
    const centerX = win && ratio !== 1 ? (win.scrollX + win.innerWidth / 2) * ratio - win.innerWidth / 2 : null
    root.style.setProperty(cssVar, String(nextZoom))
    if (win && centerY !== null && centerX !== null && typeof win.scrollTo === 'function') {
      win.scrollTo(Math.max(0, centerX), Math.max(0, centerY))
    }
  } catch {
    // 忽略不可访问或已卸载的 iframe
  }
}

function setZoomForTarget(target: 'modern' | 'guji', next: number) {
  const clamped = clampZoom(next)
  if (target === 'modern') {
    const prev = modernZoom.value
    modernZoom.value = clamped
    applyFrameZoom(modernFrame.value, '--page-zoom', clamped, prev)
  } else {
    const prev = gujiZoom.value
    gujiZoom.value = clamped
    applyFrameZoom(gujiFrame.value, '--leaf-zoom', clamped, prev)
  }
}

function zoomIn() {
  const target = activeTab.value === 'guji' ? 'guji' : 'modern'
  setZoomForTarget(target, (target === 'guji' ? gujiZoom.value : modernZoom.value) + ZOOM_STEP)
}

function zoomOut() {
  const target = activeTab.value === 'guji' ? 'guji' : 'modern'
  setZoomForTarget(target, (target === 'guji' ? gujiZoom.value : modernZoom.value) - ZOOM_STEP)
}

function resetZoom() {
  const target = activeTab.value === 'guji' ? 'guji' : 'modern'
  setZoomForTarget(target, 1)
}

function fitPreviewToStage() {
  const target = activeTab.value === 'guji' ? 'guji' : 'modern'
  const frame = target === 'guji' ? gujiFrame.value : modernFrame.value
  if (!frame) return
  const availW = Math.max(200, frame.clientWidth - 48)
  const availH = Math.max(200, frame.clientHeight - 48)
  const mmToPx = 96 / 25.4
  const fallbackSize =
    target === 'guji'
      ? gujiPaper.value === 'b5'
        ? { w: 214 * mmToPx, h: 154 * mmToPx }
        : { w: 248 * mmToPx, h: 182 * mmToPx }
      : typstPaper.value === 'b5'
        ? { w: 182 * mmToPx, h: 257 * mmToPx }
        : { w: 210 * mmToPx, h: 297 * mmToPx }

  let pageW = fallbackSize.w
  let pageH = fallbackSize.h
  try {
    const selector = target === 'guji' ? '.book-leaf' : '.book-page'
    const el = frame.contentDocument?.querySelector<HTMLElement>(selector)
    if (el && el.offsetWidth > 0 && el.offsetHeight > 0) {
      pageW = el.offsetWidth
      pageH = el.offsetHeight
    }
  } catch {
    // 兜底使用物理开本换算尺寸
  }
  const fitted = Math.min(availW / pageW, availH / pageH, 1.5)
  setZoomForTarget(target, fitted)
}

function attachFrameZoomListeners(frame: HTMLIFrameElement | null, target: 'modern' | 'guji'): (() => void) | null {
  try {
    const win = frame?.contentWindow
    if (!win || typeof win.addEventListener !== 'function') return null

    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return
      event.preventDefault()
      const current = target === 'guji' ? gujiZoom.value : modernZoom.value
      const delta = Math.abs(event.deltaY) >= 40 ? (event.deltaY < 0 ? ZOOM_STEP : -ZOOM_STEP) : -event.deltaY * 0.008
      setZoomForTarget(target, current + delta)
    }

    const onKeydown = (event: KeyboardEvent) => {
      if (!event.ctrlKey && !event.metaKey) return
      if (event.key === '=' || event.key === '+') {
        event.preventDefault()
        setZoomForTarget(target, (target === 'guji' ? gujiZoom.value : modernZoom.value) + ZOOM_STEP)
      } else if (event.key === '-') {
        event.preventDefault()
        setZoomForTarget(target, (target === 'guji' ? gujiZoom.value : modernZoom.value) - ZOOM_STEP)
      } else if (event.key === '0') {
        event.preventDefault()
        setZoomForTarget(target, 1)
      }
    }

    win.addEventListener('wheel', onWheel, { passive: false })
    win.addEventListener('keydown', onKeydown)
    return () => {
      try {
        win.removeEventListener('wheel', onWheel)
        win.removeEventListener('keydown', onKeydown)
      } catch {
        // iframe 已销毁
      }
    }
  } catch {
    return null
  }
}

function onModernFrameLoad() {
  modernReady.value = true
  detachModernFrameListeners?.()
  applyFrameZoom(modernFrame.value, '--page-zoom', modernZoom.value)
  detachModernFrameListeners = attachFrameZoomListeners(modernFrame.value, 'modern')
}

function onGujiFrameLoad() {
  gujiReady.value = true
  detachGujiFrameListeners?.()
  applyFrameZoom(gujiFrame.value, '--leaf-zoom', gujiZoom.value)
  detachGujiFrameListeners = attachFrameZoomListeners(gujiFrame.value, 'guji')
}

onBeforeUnmount(() => {
  detachModernFrameListeners?.()
  detachGujiFrameListeners?.()
})

function back() {
  if (sampleId.value) {
    router.push({ name: 'sample-preview', params: { sampleId: sampleId.value } })
    return
  }
  router.push(`/publication/${publicationId.value}`)
}

function sanitizeFileName(value: string): string {
  return value.replace(/[\\/:*?"<>|$`!\r\n]/g, '-').trim() || '族谱'
}

function onTabKeydown(event: KeyboardEvent, index: number) {
  let next: number
  if (event.key === 'ArrowRight') next = (index + 1) % tabs.length
  else if (event.key === 'ArrowLeft') next = (index - 1 + tabs.length) % tabs.length
  else if (event.key === 'Home') next = 0
  else if (event.key === 'End') next = tabs.length - 1
  else return
  event.preventDefault()
  activeTab.value = tabs[next].mode
  const tabList = (event.currentTarget as HTMLElement).parentElement
  tabList?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus()
}

function downloadTextFile(extension: string, content: string, type: string, success: string) {
  if (!bookModel.value || !content) return
  message.value = ''
  actionError.value = ''
  try {
    const url = URL.createObjectURL(new Blob([content], { type }))
    const link = window.document.createElement('a')
    try {
      link.href = url
      link.download = `${fileName.value}.${extension}`
      window.document.body.appendChild(link)
      link.click()
    } finally {
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 0)
    }
    message.value = success
  } catch {
    actionError.value = '文件下载失败，请检查浏览器下载权限后重试。'
  }
}

function exportMarkdown() {
  downloadTextFile('md', markdown.value, 'text/markdown;charset=utf-8', 'Markdown 文件已下载')
}

function exportWord() {
  downloadTextFile('doc', wordHtml.value, 'application/msword;charset=utf-8', 'Word 文档已下载，可用 Word / WPS 打开')
}

function exportTypst() {
  downloadTextFile('typ', typst.value, 'text/plain;charset=utf-8', 'Typst 源码已下载')
}

function exportGuji() {
  downloadTextFile('html', gujiHtml.value, 'text/html;charset=utf-8', '古籍 HTML 已下载，可离线打开并打印')
}

async function copyTextContent(content: string, successMessage: string, fallbackMessage: string) {
  if (!content) return
  message.value = ''
  actionError.value = ''
  try {
    if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable')
    await navigator.clipboard.writeText(content)
    message.value = successMessage
  } catch {
    actionError.value = fallbackMessage
  }
}

async function copyMarkdown() {
  await copyTextContent(
    markdown.value,
    'Markdown 全文已复制',
    '无法访问剪贴板，请使用右上角「下载 Markdown」获取全文。',
  )
}

async function copyTypstSource() {
  await copyTextContent(typst.value, 'Typst 源码已复制', '无法访问剪贴板，请使用右上角「下载 .typ」获取源码。')
}

async function copyCompileCommand() {
  await copyTextContent(compileCommand.value, '编译命令已复制', `无法访问剪贴板，请手动复制：${compileCommand.value}`)
}

function printPreviewFrame(frame: HTMLIFrameElement | null, fallbackHint: string) {
  message.value = ''
  actionError.value = ''
  try {
    const printWindow = frame?.contentWindow
    if (!printWindow || typeof printWindow.print !== 'function') throw new Error('Print unavailable')
    printWindow.focus()
    printWindow.print()
    message.value = '已请求打开打印窗口；如未弹出，请下载后用浏览器打开打印。'
  } catch {
    actionError.value = fallbackHint
  }
}

function printModern() {
  printPreviewFrame(modernFrame.value, '无法打开打印窗口。可下载 .typ 源码本地执行 typst compile 输出 PDF。')
}

function printGuji() {
  printPreviewFrame(gujiFrame.value, '无法打开打印窗口。请下载古籍 HTML，用浏览器打开后选择「打印 / 存为 PDF」。')
}
</script>

<template>
  <main class="flex h-dvh flex-col overflow-hidden bg-background text-foreground">
    <!-- Top Studio Header (48px aligned with WorkbenchHeader) -->
    <header
      class="flex min-h-12 shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border bg-card px-4 py-1.5 lg:grid lg:grid-cols-[1fr_auto_1fr] lg:px-5"
    >
      <div class="flex min-w-0 items-center gap-2.5">
        <button
          class="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border-0 bg-transparent px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          type="button"
          :title="sampleId ? '返回范本画布' : '返回族谱'"
          data-testid="back-publication"
          @click="back"
        >
          <AppIcon name="arrow-left" :size="14" :stroke-width="1.8" />
          <span>返回</span>
        </button>
        <span class="h-4 w-px shrink-0 bg-border" aria-hidden="true" />
        <h1 class="m-0 truncate text-sm font-semibold text-foreground">
          {{ publication?.title || '族谱出版工作台' }}
        </h1>
        <BaseTag v-if="publication && !loading && !loadError" size="sm" outlined>{{ revisionLabel }}</BaseTag>
        <BaseTag v-if="sampleId" size="sm" variant="accent" pill>范本预览</BaseTag>
      </div>

      <div
        v-if="publication && !loading && !loadError"
        class="inline-flex items-center gap-1 rounded-lg bg-muted p-1"
        role="tablist"
        aria-label="出版格式"
      >
        <button
          v-for="(tab, index) in tabs"
          :id="`export-tab-${tab.mode}`"
          :key="tab.mode"
          type="button"
          role="tab"
          class="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md border-0 px-3 text-xs transition-all"
          :class="
            activeTab === tab.mode
              ? 'bg-card font-medium text-foreground shadow-2xs'
              : 'bg-transparent font-medium text-muted-foreground hover:text-foreground'
          "
          :data-testid="`tab-${tab.mode}`"
          :aria-selected="activeTab === tab.mode"
          :aria-controls="`export-panel-${tab.mode}`"
          :tabindex="activeTab === tab.mode ? 0 : -1"
          @click="activeTab = tab.mode"
          @keydown="onTabKeydown($event, index)"
        >
          <AppIcon :name="tab.icon" :size="14" :stroke-width="1.8" />
          <span>{{ tab.label }}</span>
        </button>
      </div>

      <div class="flex items-center justify-end gap-1.5">
        <template v-if="publication && !loading && !loadError && bookModel && !bookError">
          <template v-if="activeTab === 'markdown'">
            <button
              class="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-border bg-card px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-accent"
              type="button"
              data-testid="download-word"
              @click="exportWord"
            >
              <AppIcon name="download" :size="14" :stroke-width="1.8" />
              <span>下载 Word</span>
            </button>
            <button
              class="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border-0 bg-primary px-3 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90"
              type="button"
              data-testid="download-markdown"
              @click="exportMarkdown"
            >
              <AppIcon name="download" :size="14" :stroke-width="1.8" />
              <span>下载 Markdown</span>
            </button>
          </template>
          <template v-else-if="activeTab === 'typst'">
            <button
              class="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-border bg-card px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-accent"
              type="button"
              data-testid="download-typst"
              @click="exportTypst"
            >
              <AppIcon name="download" :size="14" :stroke-width="1.8" />
              <span>下载 .typ</span>
            </button>
            <button
              v-if="typstViewMode === 'preview'"
              class="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border-0 bg-primary px-3 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-45"
              type="button"
              data-testid="print-modern"
              :disabled="!modernReady"
              @click="printModern"
            >
              <AppIcon name="printer" :size="14" :stroke-width="1.8" />
              <span>打印 / PDF</span>
            </button>
          </template>
          <template v-else>
            <button
              class="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-border bg-card px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-accent"
              type="button"
              data-testid="download-guji"
              @click="exportGuji"
            >
              <AppIcon name="download" :size="14" :stroke-width="1.8" />
              <span>下载 HTML</span>
            </button>
            <button
              class="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border-0 bg-primary px-3 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-45"
              type="button"
              data-testid="print-guji"
              :disabled="!gujiReady"
              @click="printGuji"
            >
              <AppIcon name="printer" :size="14" :stroke-width="1.8" />
              <span>打印 / 竖排 PDF</span>
            </button>
          </template>
          <span class="mx-1 h-4 w-px shrink-0 bg-border" aria-hidden="true" />
        </template>
        <DarkModeToggle />
      </div>
    </header>

    <section v-if="loading" class="flex flex-1 items-center justify-center text-sm text-muted-foreground" role="status">
      正在加载族谱数据...
    </section>
    <section
      v-else-if="loadError"
      class="flex flex-1 items-center justify-center text-sm font-medium text-destructive"
      role="alert"
    >
      {{ loadError }}
    </section>

    <section
      v-else-if="publication"
      :id="`export-panel-${activeTab}`"
      class="relative flex min-h-0 flex-1 flex-col overflow-hidden outline-none lg:flex-row"
      role="tabpanel"
      :aria-labelledby="`export-tab-${activeTab}`"
      tabindex="0"
    >
      <p
        v-if="bookError"
        class="m-6 rounded-xl border border-destructive/30 bg-destructive/10 px-5 py-4 text-sm font-medium text-destructive"
        role="alert"
        data-testid="book-error"
      >
        {{ bookError }}。请在世系工作台核对世代关系后重试。
      </p>

      <template v-else-if="bookModel">
        <!-- Left Config Sidebar (flat hairline-divided layout) -->
        <aside
          class="flex max-h-64 w-full shrink-0 flex-col overflow-hidden border-b border-border bg-card lg:max-h-none lg:w-72 lg:border-b-0 lg:border-r"
          aria-label="出版参数配置"
        >
          <div
            class="flex shrink-0 items-center justify-between border-b border-border bg-muted/20 px-4 py-2.5 text-xs"
            aria-label="族谱数据统计"
          >
            <span class="font-medium text-foreground">印前校样</span>
            <span class="tabular-nums text-muted-foreground">{{ colophonSummary }}</span>
          </div>

          <div class="min-h-0 flex-1 divide-y divide-border overflow-y-auto px-4">
            <div class="flex flex-col gap-3.5 py-4">
              <h2 class="m-0 text-[11px] font-medium text-muted-foreground">
                {{ activeTab === 'markdown' ? '草稿说明' : activeTab === 'typst' ? '现代谱书版式' : '古籍刻本版式' }}
              </h2>

              <template v-if="activeTab === 'markdown'">
                <p class="m-0 text-xs leading-relaxed text-muted-foreground">
                  按世代与人物整理的标准 Markdown 正文，适合导入 Word、WPS、Typora 或 Obsidian 深度校订。
                </p>
                <div class="flex items-center justify-between border-t border-border/70 pt-3 text-xs">
                  <span class="text-muted-foreground">正文规模</span>
                  <span class="font-medium tabular-nums text-foreground">{{ markdown.length }} 字</span>
                </div>
                <p v-if="markdown.length > markdownPreview.length" class="m-0 text-[11px] leading-relaxed text-muted-foreground">
                  右侧预览前 {{ markdownPreview.length }} 字，可点击「复制全文」或「下载 Markdown」获取完整内容。
                </p>
              </template>

              <template v-else-if="activeTab === 'typst'">
                <div class="flex flex-col gap-1.5">
                  <span class="text-xs font-medium text-foreground">预览视图</span>
                  <div class="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1" role="group" aria-label="现代谱书视图">
                    <button
                      type="button"
                      class="h-7 cursor-pointer rounded-md border-0 text-xs transition-all"
                      :class="
                        typstViewMode === 'preview'
                          ? 'bg-card font-medium text-foreground shadow-2xs'
                          : 'bg-transparent font-medium text-muted-foreground hover:text-foreground'
                      "
                      :aria-pressed="typstViewMode === 'preview'"
                      data-testid="typst-view-preview"
                      @click="typstViewMode = 'preview'"
                    >
                      成书预览
                    </button>
                    <button
                      type="button"
                      class="h-7 cursor-pointer rounded-md border-0 text-xs transition-all"
                      :class="
                        typstViewMode === 'source'
                          ? 'bg-card font-medium text-foreground shadow-2xs'
                          : 'bg-transparent font-medium text-muted-foreground hover:text-foreground'
                      "
                      :aria-pressed="typstViewMode === 'source'"
                      data-testid="typst-view-source"
                      @click="typstViewMode = 'source'"
                    >
                      .typ 源码
                    </button>
                  </div>
                </div>

                <div class="flex flex-col gap-1.5">
                  <span class="text-xs font-medium text-foreground">版式配色</span>
                  <div class="grid grid-cols-2 gap-2" role="group" aria-label="现代谱书配色" data-testid="typst-accent">
                    <button
                      type="button"
                      class="flex cursor-pointer items-center gap-2 rounded-lg border p-2 text-left transition-colors"
                      :class="
                        typstAccent === 'vermilion'
                          ? 'border-foreground bg-muted/40'
                          : 'border-border bg-card hover:bg-accent/60'
                      "
                      :aria-pressed="typstAccent === 'vermilion'"
                      data-testid="typst-accent-vermilion"
                      @click="typstAccent = 'vermilion'"
                    >
                      <span class="h-6 w-1 shrink-0 rounded-full bg-red-700" aria-hidden="true" />
                      <span class="flex flex-col">
                        <span class="text-xs font-medium text-foreground">朱红典雅</span>
                        <span class="text-[10px] text-muted-foreground">朱砂题签</span>
                      </span>
                    </button>
                    <button
                      type="button"
                      class="flex cursor-pointer items-center gap-2 rounded-lg border p-2 text-left transition-colors"
                      :class="
                        typstAccent === 'ink'
                          ? 'border-foreground bg-muted/40'
                          : 'border-border bg-card hover:bg-accent/60'
                      "
                      :aria-pressed="typstAccent === 'ink'"
                      data-testid="typst-accent-ink"
                      @click="typstAccent = 'ink'"
                    >
                      <span class="h-6 w-1 shrink-0 rounded-full bg-zinc-900 dark:bg-zinc-200" aria-hidden="true" />
                      <span class="flex flex-col">
                        <span class="text-xs font-medium text-foreground">墨黑素雅</span>
                        <span class="text-[10px] text-muted-foreground">纯墨雅致</span>
                      </span>
                    </button>
                  </div>
                </div>

                <div class="flex flex-col gap-1.5">
                  <span class="text-xs font-medium text-foreground">纸张开本</span>
                  <div class="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1" role="group" aria-label="现代谱书纸张开本" data-testid="typst-paper">
                    <button
                      type="button"
                      class="h-7 cursor-pointer rounded-md border-0 text-xs transition-all"
                      :class="
                        typstPaper === 'a4'
                          ? 'bg-card font-medium text-foreground shadow-2xs'
                          : 'bg-transparent font-medium text-muted-foreground hover:text-foreground'
                      "
                      :aria-pressed="typstPaper === 'a4'"
                      data-testid="typst-paper-a4"
                      @click="typstPaper = 'a4'"
                    >
                      A4 标准版
                    </button>
                    <button
                      type="button"
                      class="h-7 cursor-pointer rounded-md border-0 text-xs transition-all"
                      :class="
                        typstPaper === 'b5'
                          ? 'bg-card font-medium text-foreground shadow-2xs'
                          : 'bg-transparent font-medium text-muted-foreground hover:text-foreground'
                      "
                      :aria-pressed="typstPaper === 'b5'"
                      data-testid="typst-paper-b5"
                      @click="typstPaper = 'b5'"
                    >
                      B5 精装本
                    </button>
                  </div>
                </div>

                <button
                  type="button"
                  role="switch"
                  class="flex w-full cursor-pointer items-center justify-between border-t border-border/70 bg-transparent pt-3 text-xs font-medium text-foreground transition-colors"
                  :aria-checked="includeIndex"
                  data-testid="typst-index"
                  @click="includeIndex = !includeIndex"
                >
                  <span>附双栏人名索引</span>
                  <span
                    class="flex h-4.5 w-8 items-center rounded-full p-0.5 transition-colors"
                    :class="includeIndex ? 'bg-primary justify-end' : 'bg-muted-foreground/30 justify-start'"
                    aria-hidden="true"
                  >
                    <span class="size-3.5 rounded-full bg-background shadow-xs" />
                  </span>
                </button>

                <div v-if="typstViewMode === 'source'" class="flex flex-col gap-2 rounded-lg border border-border bg-muted/30 p-2.5">
                  <div class="flex items-center justify-between text-[11px] text-muted-foreground">
                    <span>本地 Typst 编译命令</span>
                    <button
                      class="inline-flex h-6 cursor-pointer items-center gap-1 rounded-md border-0 bg-transparent px-1.5 text-[11px] font-medium text-foreground transition-colors hover:bg-accent"
                      type="button"
                      data-testid="copy-typst-command"
                      @click="copyCompileCommand"
                    >
                      <AppIcon name="copy" :size="12" :stroke-width="1.8" />
                      <span>复制</span>
                    </button>
                  </div>
                  <code class="break-all rounded-md border border-border bg-card px-2 py-1.5 font-mono text-[11px] text-foreground">
                    {{ compileCommand }}
                  </code>
                  <span v-if="typst.length > typstPreview.length" class="text-[11px] text-muted-foreground">
                    共 {{ typst.length }} 字（预览前 {{ typstPreview.length }} 字）
                  </span>
                </div>
              </template>

              <template v-else>
                <div class="flex flex-col gap-1.5">
                  <span class="text-xs font-medium text-foreground">栏线风格</span>
                  <div class="grid grid-cols-2 gap-2" role="group" aria-label="古籍栏线风格" data-testid="guji-style">
                    <button
                      type="button"
                      class="flex cursor-pointer items-center gap-2 rounded-lg border p-2 text-left transition-colors"
                      :class="
                        gujiStyle === 'zhusilan'
                          ? 'border-foreground bg-muted/40'
                          : 'border-border bg-card hover:bg-accent/60'
                      "
                      :aria-pressed="gujiStyle === 'zhusilan'"
                      data-testid="guji-style-zhusilan"
                      @click="gujiStyle = 'zhusilan'"
                    >
                      <span class="h-6 w-1 shrink-0 rounded-full bg-red-700" aria-hidden="true" />
                      <span class="flex flex-col">
                        <span class="text-xs font-medium text-foreground">朱丝栏</span>
                        <span class="text-[10px] text-muted-foreground">朱红界行</span>
                      </span>
                    </button>
                    <button
                      type="button"
                      class="flex cursor-pointer items-center gap-2 rounded-lg border p-2 text-left transition-colors"
                      :class="
                        gujiStyle === 'wusilan'
                          ? 'border-foreground bg-muted/40'
                          : 'border-border bg-card hover:bg-accent/60'
                      "
                      :aria-pressed="gujiStyle === 'wusilan'"
                      data-testid="guji-style-wusilan"
                      @click="gujiStyle = 'wusilan'"
                    >
                      <span class="h-6 w-1 shrink-0 rounded-full bg-zinc-900 dark:bg-zinc-200" aria-hidden="true" />
                      <span class="flex flex-col">
                        <span class="text-xs font-medium text-foreground">乌丝栏</span>
                        <span class="text-[10px] text-muted-foreground">墨黑界行</span>
                      </span>
                    </button>
                  </div>
                </div>

                <div class="flex flex-col gap-1.5">
                  <span class="text-xs font-medium text-foreground">刻本字体</span>
                  <div class="grid grid-cols-3 gap-1.5" role="group" aria-label="古籍刻本字体" data-testid="guji-font">
                    <button
                      v-for="item in gujiFontTiles"
                      :key="item.value"
                      type="button"
                      class="flex cursor-pointer flex-col items-center gap-1 rounded-lg border py-2 text-center transition-colors"
                      :class="
                        gujiFont === item.value
                          ? 'border-foreground bg-muted/40'
                          : 'border-border bg-card hover:bg-accent/60'
                      "
                      :aria-pressed="gujiFont === item.value"
                      :title="item.title"
                      :data-testid="`guji-font-${item.value}`"
                      @click="gujiFont = item.value"
                    >
                      <span
                        class="text-lg leading-none text-foreground"
                        :style="{ fontFamily: item.fontFamily }"
                        aria-hidden="true"
                      >
                        永
                      </span>
                      <span class="text-[10px] font-medium text-muted-foreground">{{ item.label }}</span>
                    </button>
                  </div>
                </div>

                <div class="flex flex-col gap-1.5">
                  <span class="text-xs font-medium text-foreground">句读样式</span>
                  <div class="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1" role="group" aria-label="古籍句读样式" data-testid="guji-punct">
                    <button
                      type="button"
                      class="inline-flex h-7 cursor-pointer items-center justify-center gap-1.5 rounded-md border-0 text-xs transition-all"
                      :class="
                        gujiPunct === 'zhudian'
                          ? 'bg-card font-medium text-foreground shadow-2xs'
                          : 'bg-transparent font-medium text-muted-foreground hover:text-foreground'
                      "
                      :aria-pressed="gujiPunct === 'zhudian'"
                      title="句读偏右以朱砂轻点，如善本批校"
                      data-testid="guji-punct-zhudian"
                      @click="gujiPunct = 'zhudian'"
                    >
                      <span class="size-1.5 rounded-full bg-red-700" aria-hidden="true" />
                      <span>朱笔句读</span>
                    </button>
                    <button
                      type="button"
                      class="inline-flex h-7 cursor-pointer items-center justify-center gap-1.5 rounded-md border-0 text-xs transition-all"
                      :class="
                        gujiPunct === 'ink'
                          ? 'bg-card font-medium text-foreground shadow-2xs'
                          : 'bg-transparent font-medium text-muted-foreground hover:text-foreground'
                      "
                      :aria-pressed="gujiPunct === 'ink'"
                      title="全墨竖排现代标点，清晰素净"
                      data-testid="guji-punct-ink"
                      @click="gujiPunct = 'ink'"
                    >
                      <span class="size-1.5 rounded-full bg-zinc-900 dark:bg-zinc-200" aria-hidden="true" />
                      <span>墨色标点</span>
                    </button>
                  </div>
                </div>

                <div class="flex flex-col gap-1.5">
                  <span class="text-xs font-medium text-foreground">纸张开本</span>
                  <div class="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1" role="group" aria-label="古籍纸张开本" data-testid="guji-paper">
                    <button
                      type="button"
                      class="h-7 cursor-pointer rounded-md border-0 text-xs transition-all"
                      :class="
                        gujiPaper === 'a4'
                          ? 'bg-card font-medium text-foreground shadow-2xs'
                          : 'bg-transparent font-medium text-muted-foreground hover:text-foreground'
                      "
                      :aria-pressed="gujiPaper === 'a4'"
                      data-testid="guji-paper-a4"
                      @click="gujiPaper = 'a4'"
                    >
                      A4 标准版
                    </button>
                    <button
                      type="button"
                      class="h-7 cursor-pointer rounded-md border-0 text-xs transition-all"
                      :class="
                        gujiPaper === 'b5'
                          ? 'bg-card font-medium text-foreground shadow-2xs'
                          : 'bg-transparent font-medium text-muted-foreground hover:text-foreground'
                      "
                      :aria-pressed="gujiPaper === 'b5'"
                      data-testid="guji-paper-b5"
                      @click="gujiPaper = 'b5'"
                    >
                      B5 精装本
                    </button>
                  </div>
                </div>

                <div class="flex flex-col gap-2.5 border-t border-border/70 pt-3">
                  <button
                    type="button"
                    role="switch"
                    class="flex w-full cursor-pointer items-center justify-between border-0 bg-transparent p-0 text-xs font-medium text-foreground"
                    :aria-checked="showFishTail"
                    data-testid="guji-fish-tail"
                    @click="showFishTail = !showFishTail"
                  >
                    <span>版心双花鱼尾</span>
                    <span
                      class="flex h-4.5 w-8 items-center rounded-full p-0.5 transition-colors"
                      :class="showFishTail ? 'bg-primary justify-end' : 'bg-muted-foreground/30 justify-start'"
                      aria-hidden="true"
                    >
                      <span class="size-3.5 rounded-full bg-background shadow-xs" />
                    </span>
                  </button>
                  <button
                    type="button"
                    role="switch"
                    class="flex w-full cursor-pointer items-center justify-between border-0 bg-transparent p-0 text-xs font-medium text-foreground"
                    :aria-checked="inlineJiazhu"
                    title="将配偶生卒等括号注记转为传统行内双行小字夹注"
                    data-testid="guji-inline-jiazhu"
                    @click="inlineJiazhu = !inlineJiazhu"
                  >
                    <span>行内双行夹注</span>
                    <span
                      class="flex h-4.5 w-8 items-center rounded-full p-0.5 transition-colors"
                      :class="inlineJiazhu ? 'bg-primary justify-end' : 'bg-muted-foreground/30 justify-start'"
                      aria-hidden="true"
                    >
                      <span class="size-3.5 rounded-full bg-background shadow-xs" />
                    </span>
                  </button>
                </div>
              </template>
            </div>

            <div class="flex flex-col gap-2.5 py-4">
              <h2 class="m-0 text-[11px] font-medium text-muted-foreground">修谱体例</h2>
              <div class="flex flex-col gap-1.5">
                <span class="text-xs font-medium text-foreground">外嫁支处理</span>
                <AppSelect
                  v-model="marriedOutMode"
                  variant="compact"
                  :options="marriedOutOptions"
                  data-testid="married-out-mode"
                />
              </div>
              <p class="m-0 text-xs leading-relaxed text-muted-foreground" data-testid="married-out-mode-desc">
                {{ marriedOutDescriptions[marriedOutMode] }}
              </p>
              <p
                v-if="bookModel.omittedMarriedOutCount > 0"
                class="m-0 border-l-2 border-border pl-2.5 text-xs leading-relaxed text-muted-foreground"
                data-testid="omitted-married-out-hint"
              >
                当前已略去外嫁支后裔 {{ bookModel.omittedMarriedOutCount }} 人，可随时切换上方体例显示。
              </p>
            </div>
          </div>

          <div class="hidden shrink-0 border-t border-border px-4 py-2.5 lg:block">
            <p v-if="activeTab === 'guji'" class="m-0 text-[11px] leading-relaxed text-muted-foreground">
              Ctrl + 滚轮缩放书叶 · 打印时关闭页眉页脚即可原大输出
            </p>
            <p v-else-if="activeTab === 'typst'" class="m-0 text-[11px] leading-relaxed text-muted-foreground">
              Ctrl + 滚轮缩放页面 · 支持直接打印或本地 Typst 编译
            </p>
            <p v-else class="m-0 text-[11px] leading-relaxed text-muted-foreground">
              三种格式共用同一世系模型，画布保存后此处自动同步
            </p>
          </div>
        </aside>

        <!-- Right Preview Stage -->
        <div class="relative flex min-h-0 min-w-0 flex-1 flex-col bg-muted/30">
          <template v-if="activeTab === 'markdown'">
            <div class="flex-1 overflow-y-auto p-4 sm:p-8">
              <article class="mx-auto max-w-[820px] overflow-hidden rounded-xl border border-border bg-card shadow-xs">
                <div class="flex items-center justify-between gap-3 border-b border-border bg-muted/25 px-5 py-2.5">
                  <div class="flex min-w-0 items-center gap-2 text-xs">
                    <span class="truncate font-mono font-medium text-foreground">{{ fileName }}.md</span>
                    <span class="shrink-0 tabular-nums text-muted-foreground">
                      {{ markdown.length }} 字<template v-if="markdown.length > markdownPreview.length">（预览前 {{ markdownPreview.length }} 字）</template>
                    </span>
                  </div>
                  <button
                    type="button"
                    class="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-md border border-border bg-card px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-accent"
                    data-testid="copy-markdown"
                    @click="copyMarkdown"
                  >
                    <AppIcon name="copy" :size="12" :stroke-width="1.8" />
                    <span>复制全文</span>
                  </button>
                </div>
                <pre class="markdown-preview m-0 whitespace-pre-wrap break-words p-6 font-mono text-xs leading-7 text-foreground sm:p-8">{{ markdownPreview }}</pre>
              </article>
            </div>
          </template>

          <template v-else-if="activeTab === 'typst'">
            <template v-if="typstViewMode === 'preview'">
              <p
                v-if="!modernReady"
                class="pointer-events-none absolute top-3 left-1/2 z-10 m-0 -translate-x-1/2 rounded-lg border border-border bg-card/95 px-3 py-1.5 text-xs text-muted-foreground shadow-sm backdrop-blur-md"
                role="status"
              >
                正在渲染现代谱书预览...
              </p>
              <iframe
                ref="modernFrame"
                class="h-full w-full flex-1 border-0 bg-background"
                data-testid="typst-preview-frame"
                title="现代中式谱书预览"
                sandbox="allow-same-origin allow-modals"
                :srcdoc="modernPreviewHtml"
                @load="onModernFrameLoad"
              />
            </template>
            <div v-else class="flex-1 overflow-y-auto p-4 sm:p-8">
              <article class="mx-auto max-w-[820px] overflow-hidden rounded-xl border border-border bg-card shadow-xs">
                <div class="flex items-center justify-between gap-3 border-b border-border bg-muted/25 px-5 py-2.5">
                  <div class="flex min-w-0 items-center gap-2 text-xs">
                    <span class="truncate font-mono font-medium text-foreground">{{ fileName }}.typ</span>
                    <span class="shrink-0 tabular-nums text-muted-foreground">{{ typst.length }} 字</span>
                  </div>
                  <button
                    type="button"
                    class="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-md border border-border bg-card px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-accent"
                    data-testid="copy-typst-source"
                    @click="copyTypstSource"
                  >
                    <AppIcon name="copy" :size="12" :stroke-width="1.8" />
                    <span>复制源码</span>
                  </button>
                </div>
                <pre class="typst-preview m-0 whitespace-pre-wrap break-words p-6 font-mono text-xs leading-7 text-foreground sm:p-8">{{ typstPreview }}</pre>
              </article>
            </div>
          </template>

          <template v-else>
            <p
              v-if="!gujiReady"
              class="pointer-events-none absolute top-3 left-1/2 z-10 m-0 -translate-x-1/2 rounded-lg border border-border bg-card/95 px-3 py-1.5 text-xs text-muted-foreground shadow-sm backdrop-blur-md"
              role="status"
            >
              正在准备古籍竖排预览...
            </p>
            <iframe
              ref="gujiFrame"
              class="h-full w-full flex-1 border-0 bg-background"
              data-testid="guji-preview-frame"
              title="古籍竖排预览"
              sandbox="allow-same-origin allow-modals"
              :srcdoc="gujiHtml"
              @load="onGujiFrameLoad"
            />
          </template>

          <!-- Floating Zoom HUD (unified 36px dock matching Workbench canvas) -->
          <div
            v-if="isZoomablePreview"
            class="absolute right-4 bottom-4 z-20 inline-flex h-9 items-center gap-0.5 rounded-xl border border-border bg-card/95 p-1 shadow-xs backdrop-blur-md"
            role="group"
            aria-label="预览缩放控制"
            title="支持 Ctrl + 滚轮缩放"
            data-testid="preview-zoom-hud"
          >
            <button
              class="inline-flex size-7 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:cursor-not-allowed disabled:opacity-35"
              type="button"
              aria-label="缩小预览"
              data-testid="zoom-out"
              :disabled="activeZoom <= MIN_ZOOM"
              @click="zoomOut"
            >
              <AppIcon name="minus" :size="13" :stroke-width="2" />
            </button>
            <button
              class="inline-flex h-7 min-w-11 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent px-1.5 font-mono text-xs font-medium tabular-nums text-foreground transition-colors hover:bg-accent"
              type="button"
              title="点击重置为 100%"
              data-testid="zoom-reset"
              @click="resetZoom"
            >
              {{ activeZoomPercent }}
            </button>
            <button
              class="inline-flex size-7 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:cursor-not-allowed disabled:opacity-35"
              type="button"
              aria-label="放大预览"
              data-testid="zoom-in"
              :disabled="activeZoom >= MAX_ZOOM"
              @click="zoomIn"
            >
              <AppIcon name="plus" :size="13" :stroke-width="2" />
            </button>
            <span class="mx-0.5 h-3.5 w-px bg-border" aria-hidden="true" />
            <button
              class="inline-flex size-7 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              type="button"
              title="适应整页（按当前窗口完整展示一页）"
              aria-label="适应整页"
              data-testid="zoom-fit"
              @click="fitPreviewToStage"
            >
              <AppIcon name="maximize" :size="13" :stroke-width="1.8" />
            </button>
          </div>
        </div>
      </template>

      <div v-if="actionError || message" class="pointer-events-none fixed bottom-4 left-1/2 z-50 -translate-x-1/2">
        <p
          v-if="actionError"
          class="pointer-events-auto m-0 rounded-lg border border-destructive/30 bg-destructive px-3.5 py-2 text-xs font-medium text-destructive-foreground shadow-md"
          role="alert"
          data-testid="export-error"
        >
          {{ actionError }}
        </p>
        <p
          v-if="message"
          class="pointer-events-auto m-0 rounded-lg border border-border bg-foreground px-3.5 py-2 text-xs font-medium text-background shadow-md"
          role="status"
        >
          {{ message }}
        </p>
      </div>
    </section>
  </main>
</template>
