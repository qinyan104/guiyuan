<script setup lang="ts">
import { computed, inject, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Button } from '@/components/ui/button'
import { getPublication } from '../api/publication'
import AppIcon from '../components/AppIcon.vue'
import AppSelect, { type AppSelectOption } from '../components/AppSelect.vue'
import BaseTag from '../components/BaseTag.vue'
import DarkModeToggle from '../components/DarkModeToggle.vue'
import { useAdminHeader } from '../composables/useAdminHeader'
import { usePublicationShell } from '../composables/usePublicationShell'
import BookDraftPreview from '../features/book-editor/BookDraftPreview.vue'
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
import type { TypstAccentStyle, TypstPaperSize } from '../features/book-editor/bookTypstExport'
import { sanitizeBookFileName, useBookExportActions } from '../features/book-editor/useBookExportActions'
import {
  BOOK_MAX_ZOOM,
  BOOK_MIN_ZOOM,
  useBookPreviewZoom,
  type BookZoomTarget,
} from '../features/book-editor/useBookPreviewZoom'
import { PUBLICATION_CONTEXT_KEY, type PublicationData } from '../types/family'

type ExportMode = 'modern' | 'guji' | 'draft'

const tabs: { mode: ExportMode; label: string }[] = [
  { mode: 'modern', label: '现代谱书' },
  { mode: 'guji', label: '古籍竖排' },
  { mode: 'draft', label: '文稿预览' },
]

// 仅用于古籍「刻本字体」选块内的印刷字样预览，不作为产品 UI 正文字体。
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
  'stop-at-daughter': '女儿记适某与子女，外孙及以下不续立传。',
  appendix: '主世系只录本宗，外嫁后裔归入《外嫁支录》。',
  inline: '外嫁后裔按世次并入正文，逐条标注外嫁支。',
}

const route = useRoute()
const router = useRouter()
const inAdminShell = Boolean(useAdminHeader() || usePublicationShell())
const context = inject(PUBLICATION_CONTEXT_KEY, null)
const publicationId = computed(() => Number(route.params.publicationId))
const sampleId = computed(() => context?.sampleId?.value ?? null)

const loading = ref(true)
const loadError = ref('')
const publication = ref<PublicationData | null>(null)
const activeTab = ref<ExportMode>('modern')
const marriedOutMode = ref<MarriedOutMode>('stop-at-daughter')

// 现代谱书参数
const modernPaper = ref<TypstPaperSize>('a4')
const modernAccent = ref<TypstAccentStyle>('vermilion')
const includeIndex = ref(true)
const modernFrame = ref<HTMLIFrameElement | null>(null)

// 古籍竖排参数
const gujiStyle = ref<GujiBorderStyle>('zhusilan')
const gujiFont = ref<GujiFontStyle>('fangsong')
const gujiPunct = ref<GujiPunctStyle>('zhudian')
const gujiPaper = ref<GujiPaperSize>('a4')
const showFishTail = ref(true)
const inlineJiazhu = ref(true)
const gujiFrame = ref<HTMLIFrameElement | null>(null)

const activeZoomTarget = computed<BookZoomTarget | null>(() => {
  if (activeTab.value === 'modern') return 'modern'
  if (activeTab.value === 'guji') return 'guji'
  return null
})

const {
  modernReady,
  gujiReady,
  isZoomable,
  activeZoom,
  activeZoomPercent,
  zoomIn,
  zoomOut,
  resetZoom,
  fitToStage,
  onModernFrameLoad,
  onGujiFrameLoad,
} = useBookPreviewZoom({
  activeTarget: activeZoomTarget,
  modernFrame,
  gujiFrame,
  modernPaper,
  gujiPaper,
})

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
const modernPreviewHtml = computed(() =>
  bookModel.value
    ? buildModernBookPreviewHtml(bookModel.value, {
        paper: modernPaper.value,
        accent: modernAccent.value,
        includeIndex: includeIndex.value,
      })
    : '',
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

const fileName = computed(() => sanitizeBookFileName(bookModel.value?.title || publication.value?.title || '族谱'))
const { message, actionError, clearFeedback, downloadTextFile, copyTextContent, printPreviewFrame } =
  useBookExportActions(fileName)

watch(
  [activeTab, marriedOutMode, gujiStyle, gujiFont, gujiPunct, gujiPaper, showFishTail, inlineJiazhu],
  () => {
    gujiReady.value = false
    clearFeedback()
  },
  { flush: 'sync' },
)

watch(
  [activeTab, marriedOutMode, modernPaper, modernAccent, includeIndex],
  () => {
    modernReady.value = false
    clearFeedback()
  },
  { flush: 'sync' },
)

let publicationLoadGeneration = 0

async function loadPublication() {
  const myGeneration = ++publicationLoadGeneration
  loading.value = true
  loadError.value = ''
  clearFeedback()

  if (sampleId.value && context) {
    publication.value = JSON.parse(JSON.stringify(context.pub.publication)) as PublicationData
    loading.value = false
    return
  }

  try {
    const detail = await getPublication(publicationId.value)
    if (myGeneration !== publicationLoadGeneration) return
    publication.value = detail.publication
  } catch (e) {
    if (myGeneration !== publicationLoadGeneration) return
    publication.value = null
    loadError.value = e instanceof Error ? e.message : '族谱数据加载失败'
  } finally {
    if (myGeneration === publicationLoadGeneration) {
      loading.value = false
    }
  }
}

onMounted(loadPublication)

watch([publicationId, sampleId], () => {
  loadPublication()
})

function back() {
  if (sampleId.value) {
    router.push({ name: 'sample-preview', params: { sampleId: sampleId.value } })
    return
  }
  router.push(`/publication/${publicationId.value}`)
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

function exportMarkdown() {
  if (!bookModel.value) return
  downloadTextFile('md', markdown.value, 'text/markdown;charset=utf-8', 'Markdown 文件已下载')
}

async function copyMarkdown() {
  await copyTextContent(
    markdown.value,
    'Markdown 全文已复制',
    '无法访问剪贴板，请使用右上角「下载 Markdown」获取全文。',
  )
}

function exportGuji() {
  if (!bookModel.value) return
  downloadTextFile('html', gujiHtml.value, 'text/html;charset=utf-8', '古籍 HTML 已下载，可离线打开并打印')
}

function printModern() {
  printPreviewFrame(modernFrame.value, '无法打开打印窗口，请检查浏览器打印权限后重试。')
}

function printGuji() {
  printPreviewFrame(gujiFrame.value, '无法打开打印窗口。请下载古籍 HTML，用浏览器打开后选择「打印 / 存为 PDF」。')
}
</script>

<template>
  <main
    :class="
      inAdminShell
        ? 'flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-background text-foreground'
        : 'flex h-dvh flex-col overflow-hidden bg-background text-foreground'
    "
  >
    <!-- Top Studio Header -->
    <header
      class="flex min-h-12 shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border/80 bg-card px-4 py-1.5 lg:grid lg:grid-cols-[1fr_auto_1fr] lg:px-5"
    >
      <div class="flex min-w-0 items-center gap-2">
        <Button
          v-if="!inAdminShell"
          variant="ghost"
          size="sm"
          class="tone-focus h-8 rounded-tone-sm px-2 text-xs text-muted-foreground hover:text-foreground"
          type="button"
          :title="sampleId ? '返回范本画布' : '返回族谱'"
          data-testid="back-publication"
          @click="back"
        >
          <AppIcon name="arrow-left" :size="14" :stroke-width="1.8" />
          <span>返回</span>
        </Button>
        <h1 v-if="!inAdminShell" class="m-0 truncate text-sm font-semibold text-foreground">
          {{ publication?.title || '族谱出版工作台' }}
        </h1>
        <BaseTag v-if="sampleId" size="sm" variant="accent" pill>范本预览</BaseTag>
      </div>

      <div
        v-if="publication && !loading && !loadError"
        class="inline-flex items-center gap-0.5 rounded-tone-md bg-muted/75 p-0.5"
        role="tablist"
        aria-label="出版格式"
      >
        <button
          v-for="(tab, index) in tabs"
          :id="`export-tab-${tab.mode}`"
          :key="tab.mode"
          type="button"
          role="tab"
          class="tone-focus inline-flex h-7 cursor-pointer items-center rounded-tone-sm border-0 px-3 text-xs font-medium transition-colors"
          :class="
            activeTab === tab.mode
              ? 'bg-card text-foreground shadow-tone-xs'
              : 'bg-transparent text-muted-foreground hover:text-foreground'
          "
          :data-testid="`tab-${tab.mode}`"
          :aria-selected="activeTab === tab.mode"
          :aria-controls="`export-panel-${tab.mode}`"
          :tabindex="activeTab === tab.mode ? 0 : -1"
          @click="activeTab = tab.mode"
          @keydown="onTabKeydown($event, index)"
        >
          <span>{{ tab.label }}</span>
        </button>
      </div>

      <div class="flex items-center justify-end gap-2">
        <template v-if="publication && !loading && !loadError && bookModel && !bookError">
          <template v-if="activeTab === 'modern'">
            <Button
              variant="default"
              size="sm"
              class="tone-focus h-8 rounded-tone-sm px-3 text-xs"
              type="button"
              data-testid="print-modern"
              :disabled="!modernReady"
              @click="printModern"
            >
              <AppIcon name="printer" :size="14" :stroke-width="1.8" />
              <span>打印 / 存为 PDF</span>
            </Button>
          </template>
          <template v-else-if="activeTab === 'guji'">
            <Button
              variant="outline"
              size="sm"
              class="tone-focus h-8 rounded-tone-sm px-2.5 text-xs"
              type="button"
              data-testid="download-guji"
              @click="exportGuji"
            >
              <AppIcon name="download" :size="14" :stroke-width="1.8" />
              <span>下载 HTML</span>
            </Button>
            <Button
              variant="default"
              size="sm"
              class="tone-focus h-8 rounded-tone-sm px-3 text-xs"
              type="button"
              data-testid="print-guji"
              :disabled="!gujiReady"
              @click="printGuji"
            >
              <AppIcon name="printer" :size="14" :stroke-width="1.8" />
              <span>打印 / 竖排 PDF</span>
            </Button>
          </template>
          <template v-else>
            <Button
              variant="outline"
              size="sm"
              class="tone-focus h-8 rounded-tone-sm px-2.5 text-xs"
              type="button"
              data-testid="copy-markdown"
              @click="copyMarkdown"
            >
              <AppIcon name="copy" :size="14" :stroke-width="1.8" />
              <span>复制 Markdown</span>
            </Button>
            <Button
              variant="default"
              size="sm"
              class="tone-focus h-8 rounded-tone-sm px-3 text-xs"
              type="button"
              data-testid="download-markdown"
              @click="exportMarkdown"
            >
              <AppIcon name="download" :size="14" :stroke-width="1.8" />
              <span>下载 Markdown</span>
            </Button>
          </template>
        </template>
        <DarkModeToggle v-if="!inAdminShell" compact />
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
      class="tone-focus relative flex min-h-0 flex-1 flex-col overflow-hidden lg:flex-row"
      role="tabpanel"
      :aria-labelledby="`export-tab-${activeTab}`"
      tabindex="0"
    >
      <p
        v-if="bookError"
        class="m-6 rounded-tone-lg border border-destructive/30 bg-destructive/10 px-5 py-4 text-sm font-medium text-destructive"
        role="alert"
        data-testid="book-error"
      >
        {{ bookError }}。请在世系工作台核对世代关系后重试。
      </p>

      <template v-else-if="bookModel">
        <!-- Left Config Sidebar -->
        <aside
          class="flex max-h-60 w-full shrink-0 flex-col overflow-y-auto border-b border-border/80 bg-card px-5 py-5 lg:max-h-none lg:w-64 lg:border-b-0 lg:border-r"
          aria-label="出版参数配置"
        >
          <div class="flex flex-col gap-6">
            <div class="text-xs tabular-nums text-muted-foreground" aria-label="族谱数据统计">
              {{ colophonSummary }}
            </div>

            <div class="flex flex-col gap-4">
              <!-- 现代谱书参数 -->
              <template v-if="activeTab === 'modern'">
                <div class="flex flex-col gap-1.5">
                  <span class="text-xs text-muted-foreground">配色</span>
                  <div class="grid grid-cols-2 gap-0.5 rounded-tone-md bg-muted/75 p-0.5" role="group" aria-label="现代谱书配色" data-testid="modern-accent">
                    <button
                      type="button"
                      class="tone-focus inline-flex h-7 cursor-pointer items-center justify-center gap-1.5 rounded-tone-sm border-0 text-xs font-medium transition-colors"
                      :class="
                        modernAccent === 'vermilion'
                          ? 'bg-card text-foreground shadow-tone-xs'
                          : 'bg-transparent text-muted-foreground hover:text-foreground'
                      "
                      :aria-pressed="modernAccent === 'vermilion'"
                      data-testid="modern-accent-vermilion"
                      @click="modernAccent = 'vermilion'"
                    >
                      <span class="size-1.5 rounded-full bg-[var(--color-book-vermilion)]" aria-hidden="true" />
                      <span>朱红</span>
                    </button>
                    <button
                      type="button"
                      class="tone-focus inline-flex h-7 cursor-pointer items-center justify-center gap-1.5 rounded-tone-sm border-0 text-xs font-medium transition-colors"
                      :class="
                        modernAccent === 'ink'
                          ? 'bg-card text-foreground shadow-tone-xs'
                          : 'bg-transparent text-muted-foreground hover:text-foreground'
                      "
                      :aria-pressed="modernAccent === 'ink'"
                      data-testid="modern-accent-ink"
                      @click="modernAccent = 'ink'"
                    >
                      <span class="size-1.5 rounded-full bg-foreground" aria-hidden="true" />
                      <span>墨黑</span>
                    </button>
                  </div>
                </div>

                <div class="flex flex-col gap-1.5">
                  <span class="text-xs text-muted-foreground">开本</span>
                  <div class="grid grid-cols-2 gap-0.5 rounded-tone-md bg-muted/75 p-0.5" role="group" aria-label="现代谱书纸张开本" data-testid="modern-paper">
                    <button
                      type="button"
                      class="tone-focus h-7 cursor-pointer rounded-tone-sm border-0 text-xs font-medium transition-colors"
                      :class="
                        modernPaper === 'a4'
                          ? 'bg-card text-foreground shadow-tone-xs'
                          : 'bg-transparent text-muted-foreground hover:text-foreground'
                      "
                      :aria-pressed="modernPaper === 'a4'"
                      data-testid="modern-paper-a4"
                      @click="modernPaper = 'a4'"
                    >
                      A4 标准
                    </button>
                    <button
                      type="button"
                      class="tone-focus h-7 cursor-pointer rounded-tone-sm border-0 text-xs font-medium transition-colors"
                      :class="
                        modernPaper === 'b5'
                          ? 'bg-card text-foreground shadow-tone-xs'
                          : 'bg-transparent text-muted-foreground hover:text-foreground'
                      "
                      :aria-pressed="modernPaper === 'b5'"
                      data-testid="modern-paper-b5"
                      @click="modernPaper = 'b5'"
                    >
                      B5 精装
                    </button>
                  </div>
                </div>

                <div class="flex items-center justify-between gap-2 pt-1">
                  <label for="switch-modern-index" class="cursor-pointer text-xs font-medium text-foreground">
                    附双栏人名索引
                  </label>
                  <button
                    id="switch-modern-index"
                    type="button"
                    role="switch"
                    class="tone-switch"
                    data-tone="primary"
                    :aria-checked="includeIndex"
                    data-testid="modern-index"
                    @click="includeIndex = !includeIndex"
                  >
                    <span class="tone-switch-thumb" aria-hidden="true" />
                  </button>
                </div>
              </template>

              <!-- 古籍竖排参数 -->
              <template v-else-if="activeTab === 'guji'">
                <div class="flex flex-col gap-1.5">
                  <span class="text-xs text-muted-foreground">栏线</span>
                  <div class="grid grid-cols-2 gap-0.5 rounded-tone-md bg-muted/75 p-0.5" role="group" aria-label="古籍栏线风格" data-testid="guji-style">
                    <button
                      type="button"
                      class="tone-focus inline-flex h-7 cursor-pointer items-center justify-center gap-1.5 rounded-tone-sm border-0 text-xs font-medium transition-colors"
                      :class="
                        gujiStyle === 'zhusilan'
                          ? 'bg-card text-foreground shadow-tone-xs'
                          : 'bg-transparent text-muted-foreground hover:text-foreground'
                      "
                      :aria-pressed="gujiStyle === 'zhusilan'"
                      data-testid="guji-style-zhusilan"
                      @click="gujiStyle = 'zhusilan'"
                    >
                      <span class="size-1.5 rounded-full bg-[var(--color-book-vermilion)]" aria-hidden="true" />
                      <span>朱丝栏</span>
                    </button>
                    <button
                      type="button"
                      class="tone-focus inline-flex h-7 cursor-pointer items-center justify-center gap-1.5 rounded-tone-sm border-0 text-xs font-medium transition-colors"
                      :class="
                        gujiStyle === 'wusilan'
                          ? 'bg-card text-foreground shadow-tone-xs'
                          : 'bg-transparent text-muted-foreground hover:text-foreground'
                      "
                      :aria-pressed="gujiStyle === 'wusilan'"
                      data-testid="guji-style-wusilan"
                      @click="gujiStyle = 'wusilan'"
                    >
                      <span class="size-1.5 rounded-full bg-foreground" aria-hidden="true" />
                      <span>乌丝栏</span>
                    </button>
                  </div>
                </div>

                <div class="flex flex-col gap-1.5">
                  <span class="text-xs text-muted-foreground">字体</span>
                  <div class="grid grid-cols-3 gap-0.5 rounded-tone-md bg-muted/75 p-0.5" role="group" aria-label="古籍刻本字体" data-testid="guji-font">
                    <button
                      v-for="item in gujiFontTiles"
                      :key="item.value"
                      type="button"
                      class="tone-focus flex cursor-pointer flex-col items-center gap-0.5 rounded-tone-sm border-0 py-1.5 text-center transition-colors"
                      :class="
                        gujiFont === item.value
                          ? 'bg-card text-foreground shadow-tone-xs'
                          : 'bg-transparent text-muted-foreground hover:text-foreground'
                      "
                      :aria-pressed="gujiFont === item.value"
                      :title="item.title"
                      :data-testid="`guji-font-${item.value}`"
                      @click="gujiFont = item.value"
                    >
                      <span
                        class="text-base leading-tight"
                        :style="{ fontFamily: item.fontFamily }"
                        aria-hidden="true"
                      >
                        永
                      </span>
                      <span class="text-xs font-medium">{{ item.label.slice(-2) }}</span>
                    </button>
                  </div>
                </div>

                <div class="flex flex-col gap-1.5">
                  <span class="text-xs text-muted-foreground">句读</span>
                  <div class="grid grid-cols-2 gap-0.5 rounded-tone-md bg-muted/75 p-0.5" role="group" aria-label="古籍句读样式" data-testid="guji-punct">
                    <button
                      type="button"
                      class="tone-focus inline-flex h-7 cursor-pointer items-center justify-center gap-1.5 rounded-tone-sm border-0 text-xs font-medium transition-colors"
                      :class="
                        gujiPunct === 'zhudian'
                          ? 'bg-card text-foreground shadow-tone-xs'
                          : 'bg-transparent text-muted-foreground hover:text-foreground'
                      "
                      :aria-pressed="gujiPunct === 'zhudian'"
                      title="句读偏右以朱砂轻点，如善本批校"
                      data-testid="guji-punct-zhudian"
                      @click="gujiPunct = 'zhudian'"
                    >
                      <span class="size-1.5 rounded-full bg-[var(--color-book-vermilion)]" aria-hidden="true" />
                      <span>朱笔</span>
                    </button>
                    <button
                      type="button"
                      class="tone-focus inline-flex h-7 cursor-pointer items-center justify-center gap-1.5 rounded-tone-sm border-0 text-xs font-medium transition-colors"
                      :class="
                        gujiPunct === 'ink'
                          ? 'bg-card text-foreground shadow-tone-xs'
                          : 'bg-transparent text-muted-foreground hover:text-foreground'
                      "
                      :aria-pressed="gujiPunct === 'ink'"
                      title="全墨竖排现代标点，清晰素净"
                      data-testid="guji-punct-ink"
                      @click="gujiPunct = 'ink'"
                    >
                      <span class="size-1.5 rounded-full bg-foreground" aria-hidden="true" />
                      <span>墨色</span>
                    </button>
                  </div>
                </div>

                <div class="flex flex-col gap-1.5">
                  <span class="text-xs text-muted-foreground">开本</span>
                  <div class="grid grid-cols-2 gap-0.5 rounded-tone-md bg-muted/75 p-0.5" role="group" aria-label="古籍纸张开本" data-testid="guji-paper">
                    <button
                      type="button"
                      class="tone-focus h-7 cursor-pointer rounded-tone-sm border-0 text-xs font-medium transition-colors"
                      :class="
                        gujiPaper === 'a4'
                          ? 'bg-card text-foreground shadow-tone-xs'
                          : 'bg-transparent text-muted-foreground hover:text-foreground'
                      "
                      :aria-pressed="gujiPaper === 'a4'"
                      data-testid="guji-paper-a4"
                      @click="gujiPaper = 'a4'"
                    >
                      A4 标准
                    </button>
                    <button
                      type="button"
                      class="tone-focus h-7 cursor-pointer rounded-tone-sm border-0 text-xs font-medium transition-colors"
                      :class="
                        gujiPaper === 'b5'
                          ? 'bg-card text-foreground shadow-tone-xs'
                          : 'bg-transparent text-muted-foreground hover:text-foreground'
                      "
                      :aria-pressed="gujiPaper === 'b5'"
                      data-testid="guji-paper-b5"
                      @click="gujiPaper = 'b5'"
                    >
                      B5 精装
                    </button>
                  </div>
                </div>

                <div class="flex flex-col gap-3 pt-1">
                  <div class="flex items-center justify-between gap-2">
                    <label for="switch-guji-fish-tail" class="cursor-pointer text-xs font-medium text-foreground">
                      双花鱼尾
                    </label>
                    <button
                      id="switch-guji-fish-tail"
                      type="button"
                      role="switch"
                      class="tone-switch"
                      data-tone="primary"
                      :aria-checked="showFishTail"
                      data-testid="guji-fish-tail"
                      @click="showFishTail = !showFishTail"
                    >
                      <span class="tone-switch-thumb" aria-hidden="true" />
                    </button>
                  </div>
                  <div class="flex items-center justify-between gap-2">
                    <label
                      for="switch-guji-inline-jiazhu"
                      class="cursor-pointer text-xs font-medium text-foreground"
                      title="将配偶生卒等括号注记转为传统行内双行小字夹注"
                    >
                      双行夹注
                    </label>
                    <button
                      id="switch-guji-inline-jiazhu"
                      type="button"
                      role="switch"
                      class="tone-switch"
                      data-tone="primary"
                      :aria-checked="inlineJiazhu"
                      title="将配偶生卒等括号注记转为传统行内双行小字夹注"
                      data-testid="guji-inline-jiazhu"
                      @click="inlineJiazhu = !inlineJiazhu"
                    >
                      <span class="tone-switch-thumb" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </template>

              <!-- 文稿预览概览 -->
              <template v-else>
                <div class="flex items-center justify-between text-xs">
                  <span class="text-muted-foreground">正文规模</span>
                  <span class="font-medium tabular-nums text-foreground">{{ markdown.length }} 字</span>
                </div>
                <p class="m-0 text-xs leading-relaxed text-muted-foreground">
                  右侧为排版渲染后的可读文稿，下载或复制的 Markdown 文件可在 Typora、Obsidian 等编辑器中继续润色。
                </p>
              </template>
            </div>

            <!-- 通用体例设置 -->
            <div class="flex flex-col gap-2 border-t border-border/60 pt-5">
              <span class="text-xs text-muted-foreground">外嫁支体例</span>
              <AppSelect
                v-model="marriedOutMode"
                variant="compact"
                :options="marriedOutOptions"
                data-testid="married-out-mode"
              />
              <div class="text-xs leading-relaxed text-muted-foreground" data-testid="married-out-mode-desc">
                {{ marriedOutDescriptions[marriedOutMode] }}
              </div>
              <div
                v-if="bookModel.omittedMarriedOutCount > 0"
                class="text-xs leading-relaxed text-muted-foreground"
                data-testid="omitted-married-out-hint"
              >
                当前已略去外嫁支后裔 {{ bookModel.omittedMarriedOutCount }} 人
              </div>
            </div>
          </div>
        </aside>

        <!-- Right Preview Stage -->
        <div class="relative flex min-h-0 min-w-0 flex-1 flex-col bg-background">
          <!-- 现代谱书 iframe 预览 -->
          <template v-if="activeTab === 'modern'">
            <div
              v-if="!modernReady"
              class="pointer-events-none absolute top-3 left-1/2 z-10 m-0 -translate-x-1/2 rounded-tone-md border border-border bg-card px-3 py-1.5 text-xs text-muted-foreground shadow-tone-sm"
              role="status"
            >
              正在渲染现代谱书预览...
            </div>
            <iframe
              ref="modernFrame"
              class="h-full w-full flex-1 border-0 bg-background"
              data-testid="modern-preview-frame"
              title="现代中式谱书预览"
              sandbox="allow-same-origin allow-modals"
              :srcdoc="modernPreviewHtml"
              @load="onModernFrameLoad"
            />
          </template>

          <!-- 古籍竖排 iframe 预览 -->
          <template v-else-if="activeTab === 'guji'">
            <div
              v-if="!gujiReady"
              class="pointer-events-none absolute top-3 left-1/2 z-10 m-0 -translate-x-1/2 rounded-tone-md border border-border bg-card px-3 py-1.5 text-xs text-muted-foreground shadow-tone-sm"
              role="status"
            >
              正在准备古籍竖排预览...
            </div>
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

          <!-- 渲染后的文稿预览 -->
          <div v-else class="flex-1 overflow-y-auto px-5 py-6 sm:px-10 sm:py-8">
            <BookDraftPreview :model="bookModel" />
          </div>

          <!-- Floating Zoom HUD -->
          <div
            v-if="isZoomable"
            class="absolute right-4 bottom-4 z-20 inline-flex h-8 items-center gap-0.5 rounded-tone-md border border-border bg-card px-1 shadow-tone-xs"
            role="group"
            aria-label="预览缩放控制"
            title="支持 Ctrl + 滚轮缩放"
            data-testid="preview-zoom-hud"
          >
            <Button
              variant="ghost"
              size="icon-sm"
              class="tone-focus size-6 rounded-tone-sm text-muted-foreground hover:text-foreground"
              type="button"
              aria-label="缩小预览"
              data-testid="zoom-out"
              :disabled="activeZoom <= BOOK_MIN_ZOOM"
              @click="zoomOut"
            >
              <AppIcon name="minus" :size="13" :stroke-width="2" />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              class="tone-focus h-6 min-w-10 rounded-tone-sm px-1.5 font-mono text-xs font-medium tabular-nums text-foreground"
              type="button"
              title="点击重置为 100%"
              data-testid="zoom-reset"
              @click="resetZoom"
            >
              {{ activeZoomPercent }}
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              class="tone-focus size-6 rounded-tone-sm text-muted-foreground hover:text-foreground"
              type="button"
              aria-label="放大预览"
              data-testid="zoom-in"
              :disabled="activeZoom >= BOOK_MAX_ZOOM"
              @click="zoomIn"
            >
              <AppIcon name="plus" :size="13" :stroke-width="2" />
            </Button>
            <span class="mx-0.5 h-3 w-px bg-border" aria-hidden="true" />
            <Button
              variant="ghost"
              size="icon-sm"
              class="tone-focus size-6 rounded-tone-sm text-muted-foreground hover:text-foreground"
              type="button"
              title="适应整页（按当前窗口完整展示一页）"
              aria-label="适应整页"
              data-testid="zoom-fit"
              @click="fitToStage"
            >
              <AppIcon name="maximize" :size="13" :stroke-width="1.8" />
            </Button>
          </div>
        </div>
      </template>

      <div v-if="actionError || message" class="pointer-events-none fixed bottom-4 left-1/2 z-50 -translate-x-1/2">
        <p
          v-if="actionError"
          class="pointer-events-auto m-0 rounded-tone-md border border-destructive/30 bg-destructive px-3.5 py-2 text-sm font-medium text-destructive-foreground shadow-tone-md"
          role="alert"
          data-testid="export-error"
        >
          {{ actionError }}
        </p>
        <p
          v-if="message"
          class="pointer-events-auto m-0 rounded-tone-md border border-border bg-foreground px-3.5 py-2 text-sm font-medium text-background shadow-tone-md"
          role="status"
        >
          {{ message }}
        </p>
      </div>
    </section>
  </main>
</template>
