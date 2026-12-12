<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { getPublication } from '../api/publication'
import AppIcon from '../components/AppIcon.vue'
import AppSelect, { type AppSelectOption } from '../components/AppSelect.vue'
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
import type { IconName } from '../lib/icons'
import type { PublicationData } from '../types/family'

type ExportMode = 'markdown' | 'typst' | 'guji'
type TypstViewMode = 'preview' | 'source'

const tabs: { mode: ExportMode; label: string; icon: IconName }[] = [
  { mode: 'markdown', label: 'Markdown 草稿', icon: 'file-text' },
  { mode: 'typst', label: '现代谱书', icon: 'book-open' },
  { mode: 'guji', label: '古籍竖排', icon: 'book' },
]

const gujiFontTiles: { value: GujiFontStyle; label: string; title: string }[] = [
  { value: 'fangsong', label: '清刻仿宋', title: '聚珍仿宋瘦劲风骨，最贴近清代线装谱本' },
  { value: 'songti', label: '雕版宋体', title: '明清刻本端庄中宋，横细竖粗辨识度高' },
  { value: 'kaiti', label: '写刻楷体', title: '温润书卷写刻气息，适合家藏手书风格' },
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
const publicationId = computed(() => Number(route.params.publicationId))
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

// 仅遍历一次谱书数据模型；三个格式渲染器按需惰性派生。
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

function exportTypst() {
  downloadTextFile('typ', typst.value, 'text/plain;charset=utf-8', 'Typst 源码已下载')
}

function exportGuji() {
  downloadTextFile('html', gujiHtml.value, 'text/html;charset=utf-8', '古籍 HTML 已下载，可离线打开并打印')
}

async function copyCompileCommand() {
  message.value = ''
  actionError.value = ''
  try {
    if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable')
    await navigator.clipboard.writeText(compileCommand.value)
    message.value = '编译命令已复制'
  } catch {
    actionError.value = `无法访问剪贴板，请手动复制：${compileCommand.value}`
  }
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
  <main class="publication-export">
    <header class="studio-header">
      <div class="header-left">
        <button class="back-button" type="button" title="返回族谱" data-testid="back-publication" @click="back">
          <AppIcon name="arrow-left" :size="15" :stroke-width="1.8" />
          <span>返回</span>
        </button>
        <span class="header-divider" aria-hidden="true"></span>
        <h1 class="studio-title">{{ publication?.title || "族谱出版工作台" }}</h1>
        <span v-if="publication && !loading && !loadError" class="edition-badge">{{ revisionLabel }}</span>
      </div>

      <div v-if="publication && !loading && !loadError" class="mode-rail" role="tablist" aria-label="出版格式">
        <button
          v-for="(tab, index) in tabs"
          :id="`export-tab-${tab.mode}`"
          :key="tab.mode"
          type="button"
          role="tab"
          class="mode-tab"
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

      <div class="header-right">
        <template v-if="publication && !loading && !loadError && bookModel && !bookError">
          <template v-if="activeTab === 'markdown'">
            <button class="button button--primary" type="button" data-testid="download-markdown" @click="exportMarkdown">
              <AppIcon name="download" :size="14" :stroke-width="1.8" />
              <span>下载 Markdown</span>
            </button>
          </template>
          <template v-else-if="activeTab === 'typst'">
            <button class="button" type="button" data-testid="download-typst" @click="exportTypst">
              <AppIcon name="download" :size="14" :stroke-width="1.8" />
              <span>下载 .typ</span>
            </button>
            <button
              v-if="typstViewMode === 'preview'"
              class="button button--primary"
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
            <button class="button" type="button" data-testid="download-guji" @click="exportGuji">
              <AppIcon name="download" :size="14" :stroke-width="1.8" />
              <span>下载 HTML</span>
            </button>
            <button
              class="button button--primary"
              type="button"
              data-testid="print-guji"
              :disabled="!gujiReady"
              @click="printGuji"
            >
              <AppIcon name="printer" :size="14" :stroke-width="1.8" />
              <span>打印 / 竖排 PDF</span>
            </button>
          </template>
          <span class="header-divider" aria-hidden="true"></span>
        </template>
        <DarkModeToggle />
      </div>
    </header>

    <section v-if="loading" class="state" role="status">正在加载族谱数据...</section>
    <section v-else-if="loadError" class="state state--error" role="alert">{{ loadError }}</section>
    <section
      v-else-if="publication"
      :id="`export-panel-${activeTab}`"
      class="studio-workspace"
      role="tabpanel"
      :aria-labelledby="`export-tab-${activeTab}`"
      tabindex="0"
    >
      <p v-if="bookError" class="book-error-banner" role="alert" data-testid="book-error">
        {{ bookError }}。请在世系工作台核对世代关系后重试。
      </p>

      <template v-else-if="bookModel">
        <aside class="studio-sidebar" aria-label="出版参数配置">
          <div class="colophon-strip" aria-label="族谱数据统计">
            <span class="colophon-strip__label">印前校样</span>
            <span class="colophon-strip__meta">{{ colophonSummary }}</span>
          </div>

          <div class="sidebar-section">
            <h2 class="sidebar-heading">
              {{ activeTab === 'markdown' ? '草稿说明' : activeTab === 'typst' ? '现代谱书版式' : '古籍刻本版式' }}
            </h2>

            <template v-if="activeTab === 'markdown'">
              <p class="sidebar-copy">按世代与人物整理的标准 Markdown 正文，适合导入 Word、WPS、Typora 或 Obsidian 深度校订。</p>
              <div class="info-chip">
                <span>正文规模</span>
                <span class="info-chip__val">{{ markdown.length }} 字</span>
              </div>
              <p v-if="markdown.length > markdownPreview.length" class="sidebar-hint">
                右侧预览前 {{ markdownPreview.length }} 字，点击右上角「下载 Markdown」获取全本。
              </p>
            </template>

            <template v-else-if="activeTab === 'typst'">
              <div class="field-group">
                <span class="field-label">预览视图</span>
                <div class="duo-segmented" role="group" aria-label="现代谱书视图">
                  <button
                    type="button"
                    class="duo-segmented__btn"
                    :class="{ 'is-active': typstViewMode === 'preview' }"
                    :aria-pressed="typstViewMode === 'preview'"
                    data-testid="typst-view-preview"
                    @click="typstViewMode = 'preview'"
                  >
                    成书预览
                  </button>
                  <button
                    type="button"
                    class="duo-segmented__btn"
                    :class="{ 'is-active': typstViewMode === 'source' }"
                    :aria-pressed="typstViewMode === 'source'"
                    data-testid="typst-view-source"
                    @click="typstViewMode = 'source'"
                  >
                    .typ 源码
                  </button>
                </div>
              </div>

              <div class="field-group">
                <span class="field-label">版式配色</span>
                <div class="swatch-grid" role="group" aria-label="现代谱书配色" data-testid="typst-accent">
                  <button
                    type="button"
                    class="swatch-card"
                    :class="{ 'is-active': typstAccent === 'vermilion' }"
                    :aria-pressed="typstAccent === 'vermilion'"
                    data-testid="typst-accent-vermilion"
                    @click="typstAccent = 'vermilion'"
                  >
                    <span class="swatch-bar swatch-bar--vermilion" aria-hidden="true"></span>
                    <span class="swatch-text">
                      <span>朱红典雅</span>
                      <span class="swatch-sub">朱砂题签</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    class="swatch-card"
                    :class="{ 'is-active': typstAccent === 'ink' }"
                    :aria-pressed="typstAccent === 'ink'"
                    data-testid="typst-accent-ink"
                    @click="typstAccent = 'ink'"
                  >
                    <span class="swatch-bar swatch-bar--ink" aria-hidden="true"></span>
                    <span class="swatch-text">
                      <span>墨黑素雅</span>
                      <span class="swatch-sub">纯墨雅致</span>
                    </span>
                  </button>
                </div>
              </div>

              <div class="field-group">
                <span class="field-label">纸张开本</span>
                <div class="duo-segmented" role="group" aria-label="现代谱书纸张开本" data-testid="typst-paper">
                  <button
                    type="button"
                    class="duo-segmented__btn"
                    :class="{ 'is-active': typstPaper === 'a4' }"
                    :aria-pressed="typstPaper === 'a4'"
                    data-testid="typst-paper-a4"
                    @click="typstPaper = 'a4'"
                  >
                    A4 标准版
                  </button>
                  <button
                    type="button"
                    class="duo-segmented__btn"
                    :class="{ 'is-active': typstPaper === 'b5' }"
                    :aria-pressed="typstPaper === 'b5'"
                    data-testid="typst-paper-b5"
                    @click="typstPaper = 'b5'"
                  >
                    B5 精装本
                  </button>
                </div>
              </div>

              <div class="toggle-list">
                <button
                  type="button"
                  role="switch"
                  class="switch-row"
                  :class="{ 'is-on': includeIndex }"
                  :aria-checked="includeIndex"
                  data-testid="typst-index"
                  @click="includeIndex = !includeIndex"
                >
                  <span class="switch-row__label">附双栏人名索引</span>
                  <span class="switch-track" aria-hidden="true"><span class="switch-thumb"></span></span>
                </button>
              </div>

              <div v-if="typstViewMode === 'source'" class="command-card">
                <div class="command-card__head">
                  <span>本地 Typst 编译命令</span>
                  <button
                    class="link-button"
                    type="button"
                    data-testid="copy-typst-command"
                    @click="copyCompileCommand"
                  >
                    <AppIcon name="copy" :size="12" :stroke-width="1.8" />
                    <span>复制</span>
                  </button>
                </div>
                <code>{{ compileCommand }}</code>
                <span v-if="typst.length > typstPreview.length" class="command-card__meta">
                  共 {{ typst.length }} 字（预览前 {{ typstPreview.length }} 字）
                </span>
              </div>
            </template>

            <template v-else>
              <div class="field-group">
                <span class="field-label">栏线风格</span>
                <div class="swatch-grid" role="group" aria-label="古籍栏线风格" data-testid="guji-style">
                  <button
                    type="button"
                    class="swatch-card"
                    :class="{ 'is-active': gujiStyle === 'zhusilan' }"
                    :aria-pressed="gujiStyle === 'zhusilan'"
                    data-testid="guji-style-zhusilan"
                    @click="gujiStyle = 'zhusilan'"
                  >
                    <span class="rule-sample rule-sample--vermilion" aria-hidden="true"></span>
                    <span class="swatch-text">
                      <span>朱丝栏</span>
                      <span class="swatch-sub">朱红界行</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    class="swatch-card"
                    :class="{ 'is-active': gujiStyle === 'wusilan' }"
                    :aria-pressed="gujiStyle === 'wusilan'"
                    data-testid="guji-style-wusilan"
                    @click="gujiStyle = 'wusilan'"
                  >
                    <span class="rule-sample rule-sample--ink" aria-hidden="true"></span>
                    <span class="swatch-text">
                      <span>乌丝栏</span>
                      <span class="swatch-sub">墨黑界行</span>
                    </span>
                  </button>
                </div>
              </div>

              <div class="field-group">
                <span class="field-label">刻本字体</span>
                <div class="font-grid" role="group" aria-label="古籍刻本字体" data-testid="guji-font">
                  <button
                    v-for="item in gujiFontTiles"
                    :key="item.value"
                    type="button"
                    class="font-tile"
                    :class="{ 'is-active': gujiFont === item.value }"
                    :aria-pressed="gujiFont === item.value"
                    :title="item.title"
                    :data-testid="`guji-font-${item.value}`"
                    @click="gujiFont = item.value"
                  >
                    <span class="font-tile__glyph" :class="`font-tile__glyph--${item.value}`" aria-hidden="true">永</span>
                    <span class="font-tile__name">{{ item.label }}</span>
                  </button>
                </div>
              </div>

              <div class="field-group">
                <span class="field-label">句读样式</span>
                <div class="duo-segmented" role="group" aria-label="古籍句读样式" data-testid="guji-punct">
                  <button
                    type="button"
                    class="duo-segmented__btn"
                    :class="{ 'is-active': gujiPunct === 'zhudian' }"
                    :aria-pressed="gujiPunct === 'zhudian'"
                    title="句读偏右以朱砂轻点，如善本批校"
                    data-testid="guji-punct-zhudian"
                    @click="gujiPunct = 'zhudian'"
                  >
                    <span class="punct-dot punct-dot--vermilion" aria-hidden="true"></span>
                    <span>朱笔句读</span>
                  </button>
                  <button
                    type="button"
                    class="duo-segmented__btn"
                    :class="{ 'is-active': gujiPunct === 'ink' }"
                    :aria-pressed="gujiPunct === 'ink'"
                    title="全墨竖排现代标点，清晰素净"
                    data-testid="guji-punct-ink"
                    @click="gujiPunct = 'ink'"
                  >
                    <span class="punct-dot punct-dot--ink" aria-hidden="true"></span>
                    <span>墨色标点</span>
                  </button>
                </div>
              </div>

              <div class="field-group">
                <span class="field-label">纸张开本</span>
                <div class="duo-segmented" role="group" aria-label="古籍纸张开本" data-testid="guji-paper">
                  <button
                    type="button"
                    class="duo-segmented__btn"
                    :class="{ 'is-active': gujiPaper === 'a4' }"
                    :aria-pressed="gujiPaper === 'a4'"
                    data-testid="guji-paper-a4"
                    @click="gujiPaper = 'a4'"
                  >
                    A4 标准版
                  </button>
                  <button
                    type="button"
                    class="duo-segmented__btn"
                    :class="{ 'is-active': gujiPaper === 'b5' }"
                    :aria-pressed="gujiPaper === 'b5'"
                    data-testid="guji-paper-b5"
                    @click="gujiPaper = 'b5'"
                  >
                    B5 精装本
                  </button>
                </div>
              </div>

              <div class="toggle-list">
                <button
                  type="button"
                  role="switch"
                  class="switch-row"
                  :class="{ 'is-on': showFishTail }"
                  :aria-checked="showFishTail"
                  data-testid="guji-fish-tail"
                  @click="showFishTail = !showFishTail"
                >
                  <span class="switch-row__label">版心双花鱼尾</span>
                  <span class="switch-track" aria-hidden="true"><span class="switch-thumb"></span></span>
                </button>
                <button
                  type="button"
                  role="switch"
                  class="switch-row"
                  :class="{ 'is-on': inlineJiazhu }"
                  :aria-checked="inlineJiazhu"
                  title="将配偶生卒等括号注记转为传统行内双行小字夹注"
                  data-testid="guji-inline-jiazhu"
                  @click="inlineJiazhu = !inlineJiazhu"
                >
                  <span class="switch-row__label">行内双行夹注</span>
                  <span class="switch-track" aria-hidden="true"><span class="switch-thumb"></span></span>
                </button>
              </div>
            </template>
          </div>

          <div class="sidebar-section">
            <h2 class="sidebar-heading">修谱体例</h2>
            <div class="field-group">
              <span class="field-label">外嫁支处理</span>
              <AppSelect
                v-model="marriedOutMode"
                variant="compact"
                :options="marriedOutOptions"
                data-testid="married-out-mode"
              />
            </div>
            <p class="sidebar-hint" data-testid="married-out-mode-desc">
              {{ marriedOutDescriptions[marriedOutMode] }}
            </p>
            <p v-if="bookModel.omittedMarriedOutCount > 0" class="sidebar-hint" data-testid="omitted-married-out-hint">
              当前已略去外嫁支后裔 {{ bookModel.omittedMarriedOutCount }} 人，可随时切换上方体例显示。
            </p>
          </div>

          <div class="sidebar-footer">
            <p v-if="activeTab === 'guji'" class="sidebar-tip">
              Ctrl + 滚轮缩放书叶 · 打印时关闭页眉页脚，自动按 100% 原大输出
            </p>
            <p v-else-if="activeTab === 'typst'" class="sidebar-tip">
              Ctrl + 滚轮缩放页面 · 支持直接打印或下载 .typ 源码本地编译印刷版
            </p>
            <p v-else class="sidebar-tip">
              三种格式共用同一份世系模型，主画布更新后此处自动同步
            </p>
          </div>
        </aside>

        <div class="studio-stage">
          <template v-if="activeTab === 'markdown'">
            <div class="doc-scroll">
              <article class="doc-sheet">
                <pre class="markdown-preview source-preview">{{ markdownPreview }}</pre>
              </article>
            </div>
          </template>

          <template v-else-if="activeTab === 'typst'">
            <template v-if="typstViewMode === 'preview'">
              <p v-if="!modernReady" class="stage-status" role="status">正在渲染现代谱书预览...</p>
              <iframe
                ref="modernFrame"
                class="book-preview-frame"
                data-testid="typst-preview-frame"
                title="现代中式谱书预览"
                sandbox="allow-same-origin allow-modals"
                :srcdoc="modernPreviewHtml"
                @load="onModernFrameLoad"
              />
            </template>
            <div v-else class="doc-scroll">
              <article class="doc-sheet">
                <pre class="typst-preview source-preview">{{ typstPreview }}</pre>
              </article>
            </div>
          </template>

          <template v-else>
            <p v-if="!gujiReady" class="stage-status" role="status">正在准备古籍竖排预览...</p>
            <iframe
              ref="gujiFrame"
              class="book-preview-frame guji-preview-frame"
              data-testid="guji-preview-frame"
              title="古籍竖排预览"
              sandbox="allow-same-origin allow-modals"
              :srcdoc="gujiHtml"
              @load="onGujiFrameLoad"
            />
          </template>

          <div
            v-if="isZoomablePreview"
            class="zoom-hud"
            role="group"
            aria-label="预览缩放控制"
            title="支持 Ctrl + 滚轮缩放"
            data-testid="preview-zoom-hud"
          >
            <button
              class="zoom-hud__btn"
              type="button"
              aria-label="缩小预览"
              data-testid="zoom-out"
              :disabled="activeZoom <= MIN_ZOOM"
              @click="zoomOut"
            >
              <AppIcon name="minus" :size="13" :stroke-width="2" />
            </button>
            <button
              class="zoom-hud__value"
              type="button"
              title="点击重置为 100%"
              data-testid="zoom-reset"
              @click="resetZoom"
            >
              {{ activeZoomPercent }}
            </button>
            <button
              class="zoom-hud__btn"
              type="button"
              aria-label="放大预览"
              data-testid="zoom-in"
              :disabled="activeZoom >= MAX_ZOOM"
              @click="zoomIn"
            >
              <AppIcon name="plus" :size="13" :stroke-width="2" />
            </button>
            <span class="zoom-hud__divider" aria-hidden="true"></span>
            <button
              class="zoom-hud__fit"
              type="button"
              title="按当前窗口缩放完整展示一页"
              data-testid="zoom-fit"
              @click="fitPreviewToStage"
            >
              <AppIcon name="maximize" :size="12" :stroke-width="1.8" />
              <span>适应整页</span>
            </button>
          </div>
        </div>
      </template>

      <div v-if="actionError || message" class="floating-feedback">
        <p v-if="actionError" class="feedback feedback--error" role="alert" data-testid="export-error">{{ actionError }}</p>
        <p v-if="message" class="feedback" role="status">{{ message }}</p>
      </div>
    </section>
  </main>
</template>

<style scoped>
.publication-export {
  display: flex;
  flex-direction: column;
  height: 100dvh;
  overflow: hidden;
  background: var(--color-neutral-1);
  color: var(--color-neutral-9);
}

/* ── 顶部印前校样栏（衬线书题 / 满高底线切换轨 / 低噪导出） ─── */
.studio-header {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: stretch;
  gap: 16px;
  height: 54px;
  padding: 0 20px;
  flex-shrink: 0;
  background: var(--color-neutral-2);
  border-bottom: 1px solid var(--color-card-stroke);
}

.header-left {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.back-button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 32px;
  padding: 0 8px 0 4px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-neutral-7);
  font-size: var(--text-copy-13);
  font-weight: 400;
  white-space: nowrap;
  cursor: pointer;
  transition: color var(--duration-fast), background-color var(--duration-fast), transform 80ms ease;
}
.back-button:hover {
  color: var(--color-neutral-10);
  background: var(--color-neutral-3);
}
.back-button:active {
  transform: scale(0.97);
}

.header-divider {
  width: 1px;
  height: 14px;
  background: var(--color-neutral-4);
  flex-shrink: 0;
}

.studio-title {
  margin: 0;
  font-family: var(--font-serif);
  font-size: var(--text-copy-16);
  font-weight: 500;
  letter-spacing: 0.06em;
  color: var(--color-neutral-10);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.edition-badge {
  display: inline-flex;
  align-items: center;
  height: 20px;
  padding: 0 8px;
  border: 1px solid var(--color-card-stroke);
  border-radius: var(--radius-sm);
  background: var(--color-neutral-1);
  color: var(--color-neutral-7);
  font-size: var(--text-label-12);
  font-weight: 400;
  letter-spacing: 0.04em;
  white-space: nowrap;
  flex-shrink: 0;
}

.mode-rail {
  display: inline-flex;
  align-items: stretch;
  gap: 4px;
  justify-self: center;
}

.mode-tab {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 0 12px;
  border: 0;
  background: transparent;
  color: var(--color-neutral-7);
  font-size: var(--text-copy-13);
  font-weight: 400;
  letter-spacing: 0.02em;
  white-space: nowrap;
  cursor: pointer;
  transition: color var(--duration-fast);
}
.mode-tab:hover {
  color: var(--color-neutral-10);
}
.mode-tab[aria-selected="true"] {
  color: var(--color-neutral-10);
  font-weight: 500;
}
.mode-tab[aria-selected="true"]::after {
  content: "";
  position: absolute;
  left: 10px;
  right: 10px;
  bottom: 0;
  height: 2px;
  border-radius: 2px 2px 0 0;
  background: var(--color-accent);
}

.header-right {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  min-width: 0;
}

.button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 34px;
  padding: 0 12px;
  border: 1px solid var(--color-neutral-4);
  border-radius: var(--radius-md);
  background: var(--color-neutral-2);
  color: var(--color-neutral-9);
  font-size: var(--text-copy-13);
  font-weight: 500;
  line-height: var(--leading-label);
  white-space: nowrap;
  cursor: pointer;
  transition: border-color var(--duration-fast), background-color var(--duration-fast), transform 80ms ease;
}
.button:hover {
  border-color: var(--color-neutral-5);
  background: var(--color-neutral-3);
}
.button:active:not(:disabled) {
  transform: scale(0.97);
}
.button--primary {
  border-color: var(--color-accent);
  background: var(--color-accent);
  color: var(--color-text-on-accent);
}
.button--primary:hover {
  background: var(--color-accent-deep);
  border-color: var(--color-accent-deep);
}
.button:disabled {
  opacity: 0.5;
  cursor: wait;
}

button:focus-visible,
[role="tabpanel"]:focus-visible {
  outline: 2px solid var(--color-accent);
  outline-offset: 2px;
}

/* ── 主工作区：272px 直觉样张侧栏 + 纯净展台 ─────────────────── */
.studio-workspace {
  position: relative;
  display: grid;
  grid-template-columns: 272px minmax(0, 1fr);
  flex: 1 1 auto;
  min-height: 0;
}

.book-error-banner {
  grid-column: 1 / -1;
  margin: 24px auto;
  max-width: 560px;
  padding: 16px 20px;
  border: 1px solid var(--color-error-border);
  border-radius: var(--radius-md);
  background: var(--color-error-bg);
  color: var(--color-error-text);
  font-size: var(--text-copy-14);
}

.studio-sidebar {
  display: flex;
  flex-direction: column;
  padding: 12px 16px;
  background: var(--color-neutral-2);
  border-right: 1px solid var(--color-card-stroke);
  overflow-y: auto;
  min-height: 0;
}

/* 顶部单行细字元信息条（印前校样 · 实时人物/家庭/叶数） */
.colophon-strip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--color-card-stroke);
  font-size: var(--text-label-12);
}
.colophon-strip__label {
  font-family: var(--font-serif);
  letter-spacing: 0.08em;
  color: var(--color-neutral-8);
  white-space: nowrap;
}
.colophon-strip__meta {
  color: var(--color-neutral-7);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.sidebar-section {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px 0;
  border-bottom: 1px solid var(--color-card-stroke);
}
.sidebar-section:last-of-type {
  border-bottom: 0;
}

.sidebar-heading {
  margin: 0;
  color: var(--color-neutral-6);
  font-size: var(--text-label-12);
  font-weight: 500;
  letter-spacing: 0.08em;
}

.sidebar-copy {
  margin: 0;
  color: var(--color-neutral-7);
  font-size: var(--text-copy-13);
  line-height: var(--leading-copy);
}
.sidebar-hint {
  margin: 0;
  color: var(--color-neutral-7);
  font-size: var(--text-label-12);
  line-height: var(--leading-copy);
}

.info-chip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 12px;
  border-radius: var(--radius-md);
  background: var(--color-neutral-1);
  border: 1px solid var(--color-card-stroke);
  font-size: var(--text-copy-13);
  color: var(--color-neutral-7);
}
.info-chip__val {
  color: var(--color-neutral-10);
  font-weight: 500;
  font-variant-numeric: tabular-nums;
}

.field-group {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.field-label {
  color: var(--color-neutral-8);
  font-size: var(--text-label-12);
  font-weight: 400;
}

/* 1. 栏线风格 / 配色：双色视觉样片卡 */
.swatch-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}
.swatch-card {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px;
  border: 1px solid var(--color-card-stroke);
  border-radius: var(--radius-md);
  background: var(--color-neutral-1);
  color: var(--color-neutral-8);
  font-size: var(--text-copy-13);
  font-weight: 400;
  cursor: pointer;
  text-align: left;
  transition: border-color var(--duration-fast), background-color var(--duration-fast), transform 80ms ease;
}
.swatch-card:hover {
  border-color: var(--color-neutral-5);
  color: var(--color-neutral-10);
}
.swatch-card:active {
  transform: scale(0.97);
}
.swatch-card.is-active {
  border-color: var(--color-accent);
  background: var(--color-neutral-2);
  color: var(--color-neutral-10);
  font-weight: 500;
  box-shadow: inset 0 0 0 1px var(--color-accent-muted);
}

.rule-sample {
  position: relative;
  width: 22px;
  height: 26px;
  flex-shrink: 0;
  padding: 2px;
  border-radius: 2px;
  background: var(--color-neutral-2);
}
.rule-sample--vermilion {
  border: 1.5px solid var(--color-book-vermilion);
}
.rule-sample--vermilion::after {
  content: "";
  display: block;
  width: 100%;
  height: 100%;
  border: 0.75px solid var(--color-book-vermilion);
  background: repeating-linear-gradient(90deg, transparent 0 4px, var(--color-book-vermilion-soft) 4px 5px);
}
.rule-sample--ink {
  border: 1.5px solid var(--color-neutral-9);
}
.rule-sample--ink::after {
  content: "";
  display: block;
  width: 100%;
  height: 100%;
  border: 0.75px solid var(--color-neutral-7);
  background: repeating-linear-gradient(90deg, transparent 0 4px, var(--color-neutral-4) 4px 5px);
}

.swatch-bar {
  width: 14px;
  height: 24px;
  border-radius: var(--radius-sm);
  flex-shrink: 0;
}
.swatch-bar--vermilion {
  background: var(--color-book-vermilion);
}
.swatch-bar--ink {
  background: var(--color-neutral-9);
}

.swatch-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  line-height: 1.25;
  min-width: 0;
}
.swatch-sub {
  font-size: var(--text-label-12);
  color: var(--color-neutral-6);
  font-weight: 400;
}

/* 2. 刻本字体：3-up 实时字形样张卡 */
.font-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 6px;
}
.font-tile {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 8px 4px 6px;
  border: 1px solid var(--color-card-stroke);
  border-radius: var(--radius-md);
  background: var(--color-neutral-1);
  color: var(--color-neutral-8);
  cursor: pointer;
  transition: border-color var(--duration-fast), background-color var(--duration-fast), transform 80ms ease;
}
.font-tile:hover {
  border-color: var(--color-neutral-5);
  color: var(--color-neutral-10);
}
.font-tile:active {
  transform: scale(0.97);
}
.font-tile.is-active {
  border-color: var(--color-accent);
  background: var(--color-neutral-2);
  color: var(--color-neutral-10);
  box-shadow: inset 0 0 0 1px var(--color-accent-muted);
}
.font-tile__glyph {
  font-size: 20px;
  line-height: 1.1;
  color: var(--color-neutral-10);
}
.font-tile__glyph--fangsong {
  font-family: "STFangsong", "FangSong_GB2312", "FangSong", var(--font-serif);
}
.font-tile__glyph--songti {
  font-family: "STZhongsong", var(--font-serif);
}
.font-tile__glyph--kaiti {
  font-family: "STKaiti", "Kaiti SC", "KaiTi", var(--font-serif);
}
.font-tile__name {
  font-size: var(--text-label-12);
  color: var(--color-neutral-7);
  white-space: nowrap;
}
.font-tile.is-active .font-tile__name {
  color: var(--color-neutral-10);
  font-weight: 500;
}

/* 3. 紧凑双栏细线切换器 */
.duo-segmented {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 4px;
  padding: 4px;
  border: 1px solid var(--color-card-stroke);
  border-radius: var(--radius-md);
  background: var(--color-neutral-1);
}
.duo-segmented__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 28px;
  padding: 2px 6px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-neutral-7);
  font-size: var(--text-label-12);
  font-weight: 400;
  white-space: nowrap;
  cursor: pointer;
  transition: color var(--duration-fast), background-color var(--duration-fast);
}
.duo-segmented__btn:hover {
  color: var(--color-neutral-10);
}
.duo-segmented__btn.is-active {
  background: var(--color-neutral-2);
  color: var(--color-neutral-10);
  font-weight: 500;
  box-shadow: var(--shadow-ring);
}

.punct-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  flex-shrink: 0;
}
.punct-dot--vermilion {
  background: var(--color-book-vermilion);
}
.punct-dot--ink {
  background: var(--color-neutral-8);
}

/* 4. 无冗余外框的细线开关行 */
.toggle-list {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.switch-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  min-height: 30px;
  padding: 4px 2px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-neutral-9);
  font-size: var(--text-copy-13);
  font-weight: 400;
  cursor: pointer;
  transition: color var(--duration-fast);
}
.switch-row:hover {
  color: var(--color-neutral-10);
}
.switch-row__label {
  text-align: left;
}
.switch-track {
  position: relative;
  display: inline-flex;
  align-items: center;
  width: 32px;
  height: 18px;
  padding: 2px;
  border-radius: var(--radius-xl);
  background: var(--color-neutral-4);
  flex-shrink: 0;
  transition: background-color var(--duration-fast);
}
.switch-thumb {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: var(--color-neutral-2);
  box-shadow: var(--shadow-ring);
  transform: translateX(0);
  transition: transform var(--duration-fast);
}
.switch-row.is-on .switch-track {
  background: var(--color-accent);
}
.switch-row.is-on .switch-thumb {
  transform: translateX(14px);
}

.command-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px;
  border: 1px solid var(--color-card-stroke);
  border-radius: var(--radius-md);
  background: var(--color-neutral-1);
}
.command-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: var(--text-label-12);
  color: var(--color-neutral-7);
}
.link-button {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px 8px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-accent);
  font-size: var(--text-label-12);
  font-weight: 500;
  cursor: pointer;
}
.link-button:hover {
  background: var(--color-accent-muted);
}
.command-card code {
  display: block;
  padding: 8px;
  border-radius: var(--radius-sm);
  background: var(--color-neutral-2);
  border: 1px solid var(--color-card-stroke);
  color: var(--color-neutral-9);
  font-family: var(--font-mono);
  font-size: var(--text-label-12);
  overflow-wrap: anywhere;
}
.command-card__meta {
  font-size: var(--text-label-12);
  color: var(--color-neutral-7);
}

.sidebar-footer {
  margin-top: auto;
  padding-top: 12px;
  border-top: 1px solid var(--color-card-stroke);
}
.sidebar-tip {
  margin: 0;
  color: var(--color-neutral-6);
  font-size: var(--text-label-12);
  line-height: 1.5;
}

/* ── 右侧纯净书页预览展台 ────────────────────────────────────── */
.studio-stage {
  position: relative;
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  background: var(--color-neutral-1);
}

.stage-status {
  margin: 0;
  padding: 8px 20px;
  color: var(--color-neutral-7);
  font-size: var(--text-label-12);
}

.book-preview-frame {
  display: block;
  width: 100%;
  flex: 1 1 auto;
  min-height: 0;
  border: 0;
  background: var(--color-neutral-1);
}

.doc-scroll {
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
  padding: 24px 32px 40px;
}

.doc-sheet {
  max-width: 820px;
  margin: 0 auto;
  padding: 32px 40px;
  border: 1px solid var(--color-card-stroke);
  border-radius: var(--radius-lg);
  background: var(--color-neutral-2);
  box-shadow: var(--shadow-whisper);
}

.source-preview {
  margin: 0;
  color: var(--color-neutral-8);
  font-family: var(--font-mono);
  font-size: var(--text-copy-14);
  line-height: 1.85;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.zoom-hud {
  position: absolute;
  right: 20px;
  bottom: 18px;
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 4px;
  border: 1px solid var(--color-card-stroke);
  border-radius: var(--radius-xl);
  background: var(--color-neutral-2);
  box-shadow: var(--shadow-float);
}
.zoom-hud__btn,
.zoom-hud__value,
.zoom-hud__fit {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  min-height: 28px;
  border: 0;
  border-radius: var(--radius-lg);
  background: transparent;
  color: var(--color-neutral-9);
  font-size: var(--text-label-12);
  font-weight: 500;
  cursor: pointer;
}
.zoom-hud__btn {
  width: 28px;
}
.zoom-hud__value {
  min-width: 46px;
  padding: 0 4px;
  font-variant-numeric: tabular-nums;
}
.zoom-hud__fit {
  padding: 0 8px;
  color: var(--color-neutral-7);
}
.zoom-hud__btn:hover:not(:disabled),
.zoom-hud__value:hover,
.zoom-hud__fit:hover {
  background: var(--color-neutral-3);
  color: var(--color-neutral-10);
}
.zoom-hud__btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}
.zoom-hud__divider {
  width: 1px;
  height: 14px;
  background: var(--color-neutral-4);
  margin: 0 4px;
}

.floating-feedback {
  position: fixed;
  top: 66px;
  right: 20px;
  z-index: var(--z-toast);
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-width: 440px;
}
.feedback {
  margin: 0;
  padding: 12px 16px;
  border: 1px solid var(--color-neutral-4);
  border-radius: var(--radius-md);
  background: var(--color-neutral-2);
  box-shadow: var(--shadow-float);
  color: var(--color-neutral-8);
  font-size: var(--text-copy-13);
  line-height: var(--leading-copy);
  overflow-wrap: anywhere;
}
.feedback--error {
  border-color: var(--color-error-border);
  background: var(--color-error-bg);
  color: var(--color-error-text);
}

.state {
  display: grid;
  flex: 1 1 auto;
  padding: 24px;
  place-items: center;
  color: var(--color-neutral-7);
}
.state--error {
  color: var(--color-error-text);
}

@media (max-width: 960px) {
  .studio-header {
    grid-template-columns: 1fr auto;
    height: auto;
    padding: 8px 16px;
  }
  .mode-rail {
    grid-column: 1 / -1;
    order: 3;
    justify-self: stretch;
    justify-content: space-between;
    border-top: 1px solid var(--color-card-stroke);
    margin-top: 4px;
  }
  .mode-tab {
    flex: 1 1 0;
    justify-content: center;
    padding: 8px 6px;
  }
  .studio-workspace {
    grid-template-columns: 1fr;
    grid-template-rows: auto minmax(0, 1fr);
  }
  .studio-sidebar {
    max-height: 260px;
    border-right: 0;
    border-bottom: 1px solid var(--color-card-stroke);
    padding: 12px 16px;
  }
  .sidebar-footer {
    display: none;
  }
  .doc-scroll {
    padding: 16px;
  }
  .doc-sheet {
    padding: 20px;
  }
}
</style>
