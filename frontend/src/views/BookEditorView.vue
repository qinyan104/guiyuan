<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { getPublication } from '../api/publication'
import AppSelect, { type AppSelectOption } from '../components/AppSelect.vue'
import DarkModeToggle from '../components/DarkModeToggle.vue'
import {
  buildGujiHtmlFromBookModel,
  type GujiBorderStyle,
  type GujiFontStyle,
  type GujiPaperSize,
  type GujiPunctStyle,
} from '../features/book-editor/bookGujiHtmlExport'
import {
  buildPublicationBookModel,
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
import type { PublicationData } from '../types/family'

type ExportMode = 'markdown' | 'typst' | 'guji'
type TypstViewMode = 'preview' | 'source'

const tabs: { mode: ExportMode; label: string }[] = [
  { mode: 'markdown', label: 'Markdown 草稿' },
  { mode: 'typst', label: 'Typst 现代谱书' },
  { mode: 'guji', label: '古籍竖排（可打印）' },
]

const paperOptions: AppSelectOption[] = [
  { value: 'a4', label: 'A4 标准版' },
  { value: 'b5', label: 'B5 精装开本' },
]
const typstAccentOptions: AppSelectOption[] = [
  { value: 'vermilion', label: '朱红典雅' },
  { value: 'ink', label: '墨黑素雅' },
]
const gujiStyleOptions: AppSelectOption[] = [
  { value: 'zhusilan', label: '朱丝栏（朱红界行）' },
  { value: 'wusilan', label: '乌丝栏（墨黑界行）' },
]
const gujiFontOptions: AppSelectOption[] = [
  { value: 'fangsong', label: '清刻仿宋', hint: '聚珍仿宋瘦劲风骨，最贴近清代线装谱本' },
  { value: 'songti', label: '雕版宋体', hint: '明清刻本端庄中宋，横细竖粗辨识度高' },
  { value: 'kaiti', label: '写刻楷体', hint: '温润书卷写刻气息，适合家藏手书风格' },
]
const gujiPunctOptions: AppSelectOption[] = [
  { value: 'zhudian', label: '朱笔句读', hint: '句读偏右以朱砂轻点，如善本批校' },
  { value: 'ink', label: '墨色标点', hint: '全墨竖排现代标点，清晰素净' },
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
const gujiHtml = computed(() =>
  bookModel.value
    ? buildGujiHtmlFromBookModel(bookModel.value, {
        style: gujiStyle.value,
        font: gujiFont.value,
        punctStyle: gujiPunct.value,
        paper: gujiPaper.value,
        showFishTail: showFishTail.value,
      })
    : '',
)
const peopleCount = computed(() => Object.keys(publication.value?.people ?? {}).length)
const familyCount = computed(() => Object.keys(publication.value?.families ?? {}).length)
const fileName = computed(() => sanitizeFileName(bookModel.value?.title || publication.value?.title || '族谱'))
const compileCommand = computed(() => `typst compile "${fileName.value}.typ"`)

watch(
  [activeTab, marriedOutMode, gujiStyle, gujiFont, gujiPunct, gujiPaper, showFishTail],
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
          ← 返回
        </button>
        <span class="header-divider" aria-hidden="true"></span>
        <h1>{{ publication?.title || "族谱出版工作台" }}</h1>
      </div>

      <div v-if="publication && !loading && !loadError" class="mode-switcher" role="tablist" aria-label="出版格式">
        <button
          v-for="(tab, index) in tabs"
          :id="`export-tab-${tab.mode}`"
          :key="tab.mode"
          type="button"
          role="tab"
          :data-testid="`tab-${tab.mode}`"
          :aria-selected="activeTab === tab.mode"
          :aria-controls="`export-panel-${tab.mode}`"
          :tabindex="activeTab === tab.mode ? 0 : -1"
          @click="activeTab = tab.mode"
          @keydown="onTabKeydown($event, index)"
        >
          {{ tab.label }}
        </button>
      </div>

      <div class="header-right">
        <template v-if="publication && !loading && !loadError && bookModel && !bookError">
          <template v-if="activeTab === 'markdown'">
            <button class="button button--primary" type="button" data-testid="download-markdown" @click="exportMarkdown">
              下载 Markdown
            </button>
          </template>
          <template v-else-if="activeTab === 'typst'">
            <button class="button" type="button" data-testid="download-typst" @click="exportTypst">下载 .typ</button>
            <button
              v-if="typstViewMode === 'preview'"
              class="button button--primary"
              type="button"
              data-testid="print-modern"
              :disabled="!modernReady"
              @click="printModern"
            >
              打印 / PDF
            </button>
          </template>
          <template v-else>
            <button class="button" type="button" data-testid="download-guji" @click="exportGuji">下载 HTML</button>
            <button
              class="button button--primary"
              type="button"
              data-testid="print-guji"
              :disabled="!gujiReady"
              @click="printGuji"
            >
              打印 / 竖排 PDF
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
          <div class="sidebar-section">
            <h2 class="sidebar-heading">谱书概况</h2>
            <div class="metrics-grid" aria-label="族谱数据统计">
              <div class="metric-item">
                <strong>{{ peopleCount }}</strong>
                <span>人物</span>
              </div>
              <div class="metric-item">
                <strong>{{ familyCount }}</strong>
                <span>家庭关系</span>
              </div>
              <div class="metric-item">
                <strong>{{ publication.revision ?? 0 }}</strong>
                <span>修订版本</span>
              </div>
            </div>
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

          <div class="sidebar-section">
            <h2 class="sidebar-heading">
              {{ activeTab === 'markdown' ? '草稿说明' : activeTab === 'typst' ? '现代谱书版式' : '古籍刻本版式' }}
            </h2>

            <template v-if="activeTab === 'markdown'">
              <p class="sidebar-copy">按世代与人物整理的标准 Markdown 正文，适合导入 Word、WPS、Typora 或 Obsidian 深度校订。</p>
              <div class="info-chip">
                <span>正文规模</span>
                <strong>{{ markdown.length }} 字</strong>
              </div>
              <p v-if="markdown.length > markdownPreview.length" class="sidebar-hint">
                右侧预览前 {{ markdownPreview.length }} 字，点击右上角「下载 Markdown」获取全本。
              </p>
            </template>

            <template v-else-if="activeTab === 'typst'">
              <div class="field-group">
                <span class="field-label">预览视图</span>
                <div class="segmented" role="group" aria-label="现代谱书视图">
                  <button
                    type="button"
                    class="segmented__btn"
                    :class="{ 'is-active': typstViewMode === 'preview' }"
                    data-testid="typst-view-preview"
                    @click="typstViewMode = 'preview'"
                  >
                    成书预览
                  </button>
                  <button
                    type="button"
                    class="segmented__btn"
                    :class="{ 'is-active': typstViewMode === 'source' }"
                    data-testid="typst-view-source"
                    @click="typstViewMode = 'source'"
                  >
                    .typ 源码
                  </button>
                </div>
              </div>

              <div class="field-group">
                <span class="field-label">纸张开本</span>
                <AppSelect v-model="typstPaper" variant="compact" :options="paperOptions" data-testid="typst-paper" />
              </div>

              <div class="field-group">
                <span class="field-label">版式配色</span>
                <AppSelect
                  v-model="typstAccent"
                  variant="compact"
                  :options="typstAccentOptions"
                  data-testid="typst-accent"
                />
              </div>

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

              <div v-if="typstViewMode === 'source'" class="command-card">
                <div class="command-card__head">
                  <span>本地 Typst 编译命令</span>
                  <button
                    class="link-button"
                    type="button"
                    data-testid="copy-typst-command"
                    @click="copyCompileCommand"
                  >
                    复制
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
                <AppSelect
                  v-model="gujiStyle"
                  variant="compact"
                  :options="gujiStyleOptions"
                  data-testid="guji-style"
                />
              </div>

              <div class="field-group">
                <span class="field-label">刻本字体</span>
                <AppSelect
                  v-model="gujiFont"
                  variant="compact"
                  :options="gujiFontOptions"
                  data-testid="guji-font"
                />
              </div>

              <div class="field-group">
                <span class="field-label">句读样式</span>
                <AppSelect
                  v-model="gujiPunct"
                  variant="compact"
                  :options="gujiPunctOptions"
                  data-testid="guji-punct"
                />
              </div>

              <div class="field-group">
                <span class="field-label">纸张开本</span>
                <AppSelect v-model="gujiPaper" variant="compact" :options="paperOptions" data-testid="guji-paper" />
              </div>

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
            </template>
          </div>

          <div class="sidebar-footer">
            <p v-if="activeTab === 'guji'" class="sidebar-tip">
              支持 Ctrl + 滚轮缩放书叶；打印时选择「另存为 PDF」并关闭页眉页脚，自动按 100% 原大输出。
            </p>
            <p v-else-if="activeTab === 'typst'" class="sidebar-tip">
              支持 Ctrl + 滚轮缩放页面；可直接「打印 / PDF」，或下载 .typ 源码用 Typst 本地编译印刷版 PDF。
            </p>
            <p v-else class="sidebar-tip">
              所有格式共用同一份世系模型，数据在世系工作台更新后此处自动同步。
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
              −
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
              +
            </button>
            <span class="zoom-hud__divider" aria-hidden="true"></span>
            <button
              class="zoom-hud__fit"
              type="button"
              title="按当前窗口缩放完整展示一页"
              data-testid="zoom-fit"
              @click="fitPreviewToStage"
            >
              适应整页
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

/* 单层平衡顶栏：左标题 / 真居中格式切换 / 右导出操作 */
.studio-header {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  align-items: center;
  gap: 16px;
  height: 56px;
  padding: 0 20px;
  flex-shrink: 0;
  background: var(--color-neutral-2);
  border-bottom: 1px solid var(--color-card-stroke);
}

.header-left {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.back-button {
  min-height: 36px;
  padding: 4px 8px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-neutral-7);
  font-size: var(--text-copy-13);
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
}
.back-button:hover {
  color: var(--color-neutral-10);
  background: var(--color-neutral-3);
}

.header-divider {
  width: 1px;
  height: 16px;
  background: var(--color-neutral-4);
  flex-shrink: 0;
}

.studio-header h1 {
  margin: 0;
  font-size: var(--text-copy-14);
  font-weight: 600;
  color: var(--color-neutral-10);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.mode-switcher {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 4px;
  border-radius: var(--radius-md);
  background: var(--color-neutral-3);
  justify-self: center;
}
.mode-switcher button {
  min-height: 32px;
  padding: 4px 16px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-neutral-7);
  font-size: var(--text-copy-13);
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
}
.mode-switcher button:hover {
  color: var(--color-neutral-10);
}
.mode-switcher button[aria-selected="true"] {
  background: var(--color-neutral-2);
  color: var(--color-neutral-10);
  box-shadow: var(--shadow-ring);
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
  min-height: 36px;
  padding: 4px 12px;
  border: 1px solid var(--color-neutral-4);
  border-radius: var(--radius-md);
  background: var(--color-neutral-2);
  color: var(--color-neutral-9);
  font-size: var(--text-copy-13);
  font-weight: 600;
  line-height: var(--leading-label);
  white-space: nowrap;
  cursor: pointer;
}
.button:hover {
  border-color: var(--color-neutral-5);
  background: var(--color-neutral-3);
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

/* 主体左右分栏：276px 左侧参数栏 + 纯净展台 */
.studio-workspace {
  position: relative;
  display: grid;
  grid-template-columns: 276px minmax(0, 1fr);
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
  gap: 20px;
  padding: 20px;
  background: var(--color-neutral-2);
  border-right: 1px solid var(--color-card-stroke);
  overflow-y: auto;
  min-height: 0;
}

.sidebar-section {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.sidebar-section + .sidebar-section {
  padding-top: 20px;
  border-top: 1px solid var(--color-card-stroke);
}

.sidebar-heading {
  margin: 0;
  color: var(--color-neutral-7);
  font-size: var(--text-label-12);
  font-weight: 600;
  letter-spacing: 0.04em;
}

.metrics-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}
.metric-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 12px 4px;
  border-radius: var(--radius-md);
  background: var(--color-neutral-1);
  border: 1px solid var(--color-card-stroke);
}
.metric-item strong {
  font-size: var(--text-copy-15);
  font-weight: 700;
  color: var(--color-neutral-10);
  font-variant-numeric: tabular-nums;
}
.metric-item span {
  font-size: var(--text-label-12);
  color: var(--color-neutral-7);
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
.info-chip strong {
  color: var(--color-neutral-10);
  font-variant-numeric: tabular-nums;
}

.field-group {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.field-label {
  color: var(--color-neutral-8);
  font-size: var(--text-copy-13);
  font-weight: 500;
}

.segmented {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 4px;
  padding: 4px;
  border-radius: var(--radius-md);
  background: var(--color-neutral-3);
}
.segmented__btn {
  min-height: 32px;
  padding: 4px 8px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-neutral-7);
  font-size: var(--text-copy-13);
  font-weight: 600;
  cursor: pointer;
}
.segmented__btn:hover {
  color: var(--color-neutral-10);
}
.segmented__btn.is-active {
  background: var(--color-neutral-2);
  color: var(--color-neutral-10);
  box-shadow: var(--shadow-ring);
}

.switch-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  min-height: 40px;
  padding: 8px 12px;
  border: 1px solid var(--color-card-stroke);
  border-radius: var(--radius-md);
  background: var(--color-neutral-1);
  color: var(--color-neutral-9);
  font-size: var(--text-copy-13);
  font-weight: 500;
  cursor: pointer;
}
.switch-row:hover {
  border-color: var(--color-neutral-4);
}
.switch-row__label {
  text-align: left;
}
.switch-track {
  position: relative;
  display: inline-flex;
  align-items: center;
  width: 36px;
  height: 20px;
  padding: 2px;
  border-radius: var(--radius-xl);
  background: var(--color-neutral-4);
  flex-shrink: 0;
}
.switch-thumb {
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: var(--color-neutral-2);
  box-shadow: var(--shadow-ring);
  transform: translateX(0);
}
.switch-row.is-on .switch-track {
  background: var(--color-accent);
}
.switch-row.is-on .switch-thumb {
  transform: translateX(16px);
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
  padding: 4px 8px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-accent);
  font-size: var(--text-label-12);
  font-weight: 600;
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
  padding-top: 16px;
  border-top: 1px solid var(--color-card-stroke);
}
.sidebar-tip {
  margin: 0;
  color: var(--color-neutral-7);
  font-size: var(--text-label-12);
  line-height: var(--leading-copy);
}

/* 右侧纯净书页预览展台 */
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
  bottom: 20px;
  display: inline-flex;
  align-items: center;
  gap: 4px;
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
  min-height: 28px;
  border: 0;
  border-radius: var(--radius-lg);
  background: transparent;
  color: var(--color-neutral-9);
  font-size: var(--text-label-12);
  font-weight: 600;
  cursor: pointer;
}
.zoom-hud__btn {
  width: 28px;
  font-size: var(--text-copy-15);
  line-height: 1;
}
.zoom-hud__value {
  min-width: 48px;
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
  height: 16px;
  background: var(--color-neutral-4);
  margin: 0 4px;
}

.floating-feedback {
  position: fixed;
  top: 68px;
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
  .mode-switcher {
    grid-column: 1 / -1;
    order: 3;
    justify-self: stretch;
    justify-content: space-between;
  }
  .mode-switcher button {
    flex: 1 1 0;
    padding: 4px 8px;
  }
  .studio-workspace {
    grid-template-columns: 1fr;
    grid-template-rows: auto minmax(0, 1fr);
  }
  .studio-sidebar {
    max-height: 240px;
    border-right: 0;
    border-bottom: 1px solid var(--color-card-stroke);
    padding: 16px;
    gap: 12px;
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
