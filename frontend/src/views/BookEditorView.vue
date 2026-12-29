<script setup lang="ts">
import { computed, inject, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { BookOpen, FileText, LayoutPanelLeft, RotateCcw, X } from 'lucide-vue-next'
import { Button } from '@/components/ui/button'
import { getPublication, getPublicationActivity } from '../api/publication'
import AppIcon from '../components/AppIcon.vue'
import BaseTag from '../components/BaseTag.vue'
import DarkModeToggle from '../components/DarkModeToggle.vue'
import { useAdminHeader } from '../composables/useAdminHeader'
import { usePublicationShell } from '../composables/usePublicationShell'
import {
  createDefaultBookExportConfig,
  isBookSectionEnabled,
} from '../features/book-editor/bookConfig'
import BookConfigTabs from '../features/book-editor/BookConfigTabs.vue'
import { type BookDiffSummary, buildBookDiffSummary } from '../features/book-editor/bookDiffModel'
import BookDraftPreview from '../features/book-editor/BookDraftPreview.vue'
import {
  buildGujiBookFromModel,
  type GujiBorderStyle,
  type GujiFontStyle,
  type GujiLayoutMode,
  type GujiPaperSize,
  type GujiPaperTone,
  type GujiPunctStyle,
} from '../features/book-editor/bookGujiHtmlExport'
import BookLayoutPanel from '../features/book-editor/BookLayoutPanel.vue'
import {
  buildPublicationBookModel,
  formatBookPersonBiography,
  formatChineseNumber,
  type BookPersonEntry,
  type MarriedOutMode,
  type PublicationBookModel,
} from '../features/book-editor/bookModel'
import {
  buildModernBookPreviewHtml,
  type ModernAccentStyle,
  type ModernPaperTone,
} from '../features/book-editor/bookModernHtmlPreview'
import BookOverrideDialogs, {
  type FrontMatterDraft,
  type FrontMatterEditTarget,
} from '../features/book-editor/BookOverrideDialogs.vue'
import { buildMarkdownFromBookModel } from '../features/book-editor/bookPublicationExport'
import type { TypstPaperSize } from '../features/book-editor/bookTypstExport'
import { useBookConfigSync } from '../features/book-editor/useBookConfigSync'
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
  { mode: 'draft', label: '文稿预览' },
  { mode: 'guji', label: '古籍竖排' },
  { mode: 'modern', label: '现代谱书' },
]

const sidebarTabMeta = {
  layout: { label: '版式', title: '版式设置' },
  rules: { label: '文风', title: '文风规则' },
  sections: { label: '章节', title: '章节编排' },
} as const

const toolbarBtnBase =
  'tool-btn tool-btn--panel inline-flex h-7 cursor-pointer items-center justify-center gap-1.5 rounded-md px-2.5 text-xs font-medium text-foreground/80 transition-colors outline-none whitespace-nowrap hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/30'

const route = useRoute()
const router = useRouter()
const inAdminShell = Boolean(useAdminHeader() || usePublicationShell())
const context = inject(PUBLICATION_CONTEXT_KEY, null)
const publicationId = computed(() => Number(route.params.publicationId))
const sampleId = computed(() => context?.sampleId?.value ?? null)

const loading = ref(true)
const loadError = ref('')
const publication = ref<PublicationData | null>(null)
const activeTab = ref<ExportMode>('draft')
const sidebarTab = ref<'layout' | 'rules' | 'sections'>('layout')
const sidebarOpen = ref(false)

function toggleSidebarTab(tab: 'layout' | 'rules' | 'sections') {
  if (sidebarOpen.value && sidebarTab.value === tab) {
    sidebarOpen.value = false
    return
  }
  sidebarTab.value = tab
  sidebarOpen.value = true
}

function resetActiveSidebarSection() {
  const defaults = createDefaultBookExportConfig()
  if (sidebarTab.value === 'layout') {
    bookConfig.value = {
      ...bookConfig.value,
      layout: defaults.layout,
      marriedOutMode: defaults.marriedOutMode,
    }
  } else if (sidebarTab.value === 'rules') {
    bookConfig.value = { ...bookConfig.value, textRules: defaults.textRules }
  } else {
    bookConfig.value = { ...bookConfig.value, sections: defaults.sections }
  }
}
const { bookConfig, configSaveState, updateBookConfig, updateLayout, hydrateBookConfig } = useBookConfigSync({
  publicationId,
  sampleId,
})

const marriedOutMode = computed<MarriedOutMode>({
  get: () => bookConfig.value.marriedOutMode,
  set: value => {
    bookConfig.value = { ...bookConfig.value, marriedOutMode: value }
  },
})

// 现代谱书参数（已接入云端 bookConfig.layout 自动保存）
const modernPaper = computed<TypstPaperSize>({
  get: () => bookConfig.value.layout.modernPaper,
  set: value => updateLayout('modernPaper', value),
})
const modernAccent = computed<ModernAccentStyle>({
  get: () => bookConfig.value.layout.modernAccent,
  set: value => updateLayout('modernAccent', value),
})
const modernPaperTone = computed<ModernPaperTone>({
  get: () => bookConfig.value.layout.modernPaperTone,
  set: value => updateLayout('modernPaperTone', value),
})
const modernFontSize = computed<number>({
  get: () => bookConfig.value.layout.modernFontSize,
  set: value => updateLayout('modernFontSize', value),
})
const includeIndex = computed<boolean>({
  get: () => bookConfig.value.layout.includeIndex,
  set: value => updateLayout('includeIndex', value),
})
const proofreadMode = ref(false)
const proofreadOnlyChanged = ref(false)
const diffSummary = ref<BookDiffSummary | null>(null)
const diffLoading = ref(false)
const modernFrame = ref<HTMLIFrameElement | null>(null)

async function ensureDiffLoaded() {
  if (diffSummary.value || diffLoading.value || sampleId.value || publicationId.value <= 0) return
  diffLoading.value = true
  try {
    const activities = await getPublicationActivity(publicationId.value)
    diffSummary.value = buildBookDiffSummary(activities)
  } catch {
    diffSummary.value = buildBookDiffSummary([])
  } finally {
    diffLoading.value = false
  }
}

watch(proofreadMode, enabled => {
  if (enabled) ensureDiffLoaded()
})

// 古籍竖排参数（已接入云端 bookConfig.layout 自动保存）
const gujiStyle = computed<GujiBorderStyle>({
  get: () => bookConfig.value.layout.gujiStyle,
  set: value => updateLayout('gujiStyle', value),
})
const gujiFont = computed<GujiFontStyle>({
  get: () => bookConfig.value.layout.gujiFont,
  set: value => updateLayout('gujiFont', value),
})
const gujiPunct = computed<GujiPunctStyle>({
  get: () => bookConfig.value.layout.gujiPunct,
  set: value => updateLayout('gujiPunct', value),
})
const gujiPaper = computed<GujiPaperSize>({
  get: () => bookConfig.value.layout.gujiPaper,
  set: value => updateLayout('gujiPaper', value),
})
const gujiPaperTone = computed<GujiPaperTone>({
  get: () => bookConfig.value.layout.gujiPaperTone,
  set: value => updateLayout('gujiPaperTone', value),
})
const gujiLayoutMode = computed<GujiLayoutMode>({
  get: () => bookConfig.value.layout.gujiLayoutMode,
  set: value => updateLayout('gujiLayoutMode', value),
})
const gujiSealText = computed<string>({
  get: () => bookConfig.value.layout.sealText,
  set: value => updateLayout('sealText', value),
})
const gujiFoldGuide = computed<boolean>({
  get: () => bookConfig.value.layout.gujiFoldGuide,
  set: value => updateLayout('gujiFoldGuide', value),
})
const showFishTail = computed<boolean>({
  get: () => bookConfig.value.layout.showFishTail,
  set: value => updateLayout('showFishTail', value),
})
const inlineJiazhu = computed<boolean>({
  get: () => bookConfig.value.layout.inlineJiazhu,
  set: value => updateLayout('inlineJiazhu', value),
})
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
  gujiLayoutMode,
})

const bookResult = computed<{ model: PublicationBookModel | null; error: string }>(() => {
  if (!publication.value) return { model: null, error: '' }
  try {
    return {
      model: buildPublicationBookModel(publication.value, {
        marriedOutMode: marriedOutMode.value,
        textRules: bookConfig.value.textRules,
        sections: bookConfig.value.sections,
        personOverrides: bookConfig.value.personOverrides,
        frontMatterOverrides: bookConfig.value.frontMatterOverrides,
      }),
      error: '',
    }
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
        paperTone: modernPaperTone.value,
        fontSizePt: modernFontSize.value,
        sealText: gujiSealText.value,
        includeIndex: includeIndex.value && isBookSectionEnabled(bookConfig.value.sections, 'index'),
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
        paperTone: gujiPaperTone.value,
        layoutMode: gujiLayoutMode.value,
        sealText: gujiSealText.value,
        showFoldGuide: gujiFoldGuide.value,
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
    return `${base} · ${gujiLeafCount.value} ${gujiLayoutMode.value === 'single' ? '页' : '叶'}`
  }
  return `${base} · ${revisionLabel.value}`
})

const fileName = computed(() => sanitizeBookFileName(bookModel.value?.title || publication.value?.title || '族谱'))
const { message, actionError, clearFeedback, downloadTextFile, copyTextContent, printPreviewFrame } =
  useBookExportActions(fileName)

const modernInitialSrcdoc = ref('')
const gujiInitialSrcdoc = ref('')
let modernPatchedOnce = false
let gujiPatchedOnce = false

function syncIframeInPlace(frame: HTMLIFrameElement | null, html: string): boolean {
  const doc = frame?.contentDocument
  if (!doc?.head || !doc?.body || typeof DOMParser === 'undefined') return false
  try {
    const parsed = new DOMParser().parseFromString(html, 'text/html')
    const newStyle = parsed.head.querySelector('style')
    const oldStyle = doc.head.querySelector('style')
    if (newStyle && oldStyle) {
      oldStyle.textContent = newStyle.textContent
    } else if (newStyle) {
      doc.head.appendChild(doc.importNode(newStyle, true))
    }
    if (parsed.title) doc.title = parsed.title
    const win = frame?.contentWindow
    const prevX = win?.scrollX ?? 0
    const prevY = win?.scrollY ?? 0
    doc.body.innerHTML = parsed.body.innerHTML
    if (win && typeof win.scrollTo === 'function') {
      win.scrollTo(prevX, prevY)
    }
    return true
  } catch {
    return false
  }
}

watch(
  modernPreviewHtml,
  html => {
    clearFeedback()
    if (!html) {
      modernInitialSrcdoc.value = ''
      modernPatchedOnce = false
      return
    }
    if (modernPatchedOnce && syncIframeInPlace(modernFrame.value, html)) {
      return
    }
    modernInitialSrcdoc.value = html
  },
  { immediate: true },
)

watch(
  gujiHtml,
  html => {
    clearFeedback()
    if (!html) {
      gujiInitialSrcdoc.value = ''
      gujiPatchedOnce = false
      return
    }
    if (gujiPatchedOnce && syncIframeInPlace(gujiFrame.value, html)) {
      return
    }
    gujiInitialSrcdoc.value = html
  },
  { immediate: true },
)

watch(activeTab, tab => {
  if (tab !== 'modern') modernPatchedOnce = false
  if (tab !== 'guji') gujiPatchedOnce = false
})

let publicationLoadGeneration = 0

async function loadPublication() {
  const myGeneration = ++publicationLoadGeneration
  loading.value = true
  loadError.value = ''
  clearFeedback()

  if (sampleId.value && context) {
    publication.value = JSON.parse(JSON.stringify(context.pub.publication)) as PublicationData
    void hydrateBookConfig(0)
    loading.value = false
    return
  }

  try {
    const detail = await getPublication(publicationId.value)
    if (myGeneration !== publicationLoadGeneration) return
    publication.value = detail.publication
    loading.value = false

    // 出版配置单独异步加载，不阻塞正文预览，也不会因旧后端/离线影响打开速度
    void hydrateBookConfig(publicationId.value)
    return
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

function onClickOutsidePanel(e: MouseEvent) {
  if (!sidebarOpen.value) return
  const target = e.target as Element | null
  if (!target) return
  if (
    target.closest('.book-float-panel') ||
    target.closest('.book-float-toolbar') ||
    target.closest('[role="listbox"]') ||
    target.closest('[role="dialog"]')
  ) {
    return
  }
  sidebarOpen.value = false
}

onMounted(() => {
  document.addEventListener('click', onClickOutsidePanel, { capture: true })
})

onBeforeUnmount(() => {
  document.removeEventListener('click', onClickOutsidePanel, { capture: true })
})

watch([publicationId, sampleId], () => {
  loadPublication()
})

const editingPersonId = ref<string | null>(null)
const editingDraftText = ref('')

const editingPersonEntry = computed<BookPersonEntry | null>(() => {
  const pid = editingPersonId.value
  const model = bookModel.value
  if (!pid || !model) return null
  for (const sec of model.generations) {
    const found = sec.entries.find(e => e.personId === pid)
    if (found) return found
  }
  for (const sec of model.marriedOutGenerations) {
    const found = sec.entries.find(e => e.personId === pid)
    if (found) return found
  }
  return model.otherEntries.find(e => e.personId === pid) ?? null
})

const editingAutoBiography = computed(() => {
  const entry = editingPersonEntry.value
  if (!entry) return ''
  return formatBookPersonBiography(entry, {
    includeIdentityInProse: true,
    clauseOrder: bookConfig.value.textRules.clauseOrder,
    ignoreOverride: true,
  })
})

function openPersonOverrideEditor(personId: string) {
  editingPersonId.value = personId
  const existing = bookConfig.value.personOverrides[personId]
  editingDraftText.value = existing ?? editingAutoBiography.value
}

function closePersonOverrideEditor() {
  editingPersonId.value = null
  editingDraftText.value = ''
}

function savePersonOverride() {
  const pid = editingPersonId.value
  if (!pid) return
  const trimmed = editingDraftText.value.trim()
  const nextOverrides = { ...bookConfig.value.personOverrides }
  if (trimmed) nextOverrides[pid] = trimmed
  else delete nextOverrides[pid]
  bookConfig.value = { ...bookConfig.value, personOverrides: nextOverrides }
  closePersonOverrideEditor()
}

function resetPersonOverride() {
  const pid = editingPersonId.value
  if (!pid) return
  const nextOverrides = { ...bookConfig.value.personOverrides }
  delete nextOverrides[pid]
  bookConfig.value = { ...bookConfig.value, personOverrides: nextOverrides }
  closePersonOverrideEditor()
}

const editingFrontMatter = ref<FrontMatterEditTarget | null>(null)
const fmDraft = ref<FrontMatterDraft>({
  title: '',
  subtitle: '',
  ancestralOrigin: '',
  hallName: '',
  familyMotto: '',
  description: '',
  revisionNotes: '',
  editorialNotesText: '',
})

function openFrontMatterEditor(target: FrontMatterEditTarget) {
  const model = bookModel.value
  if (!model) return
  fmDraft.value = {
    title: model.title || '',
    subtitle: model.subtitle || '',
    ancestralOrigin: model.preface?.ancestralOrigin || '',
    hallName: model.preface?.hallName || '',
    familyMotto: model.preface?.familyMotto || '',
    description: model.preface?.description || '',
    revisionNotes: model.preface?.revisionNotes || '',
    editorialNotesText: model.editorialNotes.join('\n'),
  }
  editingFrontMatter.value = target
}

function closeFrontMatterEditor() {
  editingFrontMatter.value = null
}

function saveFrontMatterOverride() {
  const target = editingFrontMatter.value
  if (!target) return
  const next = { ...bookConfig.value.frontMatterOverrides }
  if (target === 'cover') {
    if (fmDraft.value.title.trim()) next.title = fmDraft.value.title.trim()
    else delete next.title
    next.subtitle = fmDraft.value.subtitle.trim()
  } else if (target === 'preface') {
    for (const key of ['ancestralOrigin', 'hallName', 'familyMotto', 'description', 'revisionNotes'] as const) {
      if (fmDraft.value[key].trim()) next[key] = fmDraft.value[key].trim()
      else delete next[key]
    }
  } else {
    const lines = fmDraft.value.editorialNotesText
      .split(/\r?\n/)
      .map(s => s.trim())
      .filter(Boolean)
    if (lines.length > 0) next.editorialNotes = lines
    else delete next.editorialNotes
  }
  bookConfig.value = { ...bookConfig.value, frontMatterOverrides: next }
  closeFrontMatterEditor()
}

function resetFrontMatterOverride() {
  const target = editingFrontMatter.value
  if (!target) return
  const next = { ...bookConfig.value.frontMatterOverrides }
  if (target === 'cover') {
    delete next.title
    delete next.subtitle
  } else if (target === 'preface') {
    delete next.ancestralOrigin
    delete next.hallName
    delete next.familyMotto
    delete next.description
    delete next.revisionNotes
  } else {
    delete next.editorialNotes
  }
  bookConfig.value = { ...bookConfig.value, frontMatterOverrides: next }
  closeFrontMatterEditor()
}

function jumpToPersonInCanvas(personId: string) {
  if (!personId) return
  if (sampleId.value) {
    router.push({ name: 'sample-preview', params: { sampleId: sampleId.value }, query: { focusPersonId: personId } })
    return
  }
  router.push({ path: `/publication/${publicationId.value}`, query: { focusPersonId: personId } })
}

function handleModernFrameLoad() {
  modernPatchedOnce = true
  onModernFrameLoad()
  const doc = modernFrame.value?.contentDocument
  if (!doc) return
  doc.addEventListener('click', event => {
    const target = event.target as Element | null
    const editBtn = target?.closest?.('[data-edit-person-id]')
    const editId = editBtn?.getAttribute('data-edit-person-id')
    if (editId) {
      event.preventDefault()
      event.stopPropagation()
      openPersonOverrideEditor(editId)
      return
    }
    const personEl = target?.closest?.('[data-person-id]')
    const personId = personEl?.getAttribute('data-person-id')
    if (personId) jumpToPersonInCanvas(personId)
  })
}

function handleGujiFrameLoad() {
  gujiPatchedOnce = true
  onGujiFrameLoad()
}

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

function exportModernHtml() {
  if (!bookModel.value) return
  const cleanHtml = buildModernBookPreviewHtml(bookModel.value, {
    paper: modernPaper.value,
    accent: modernAccent.value,
    paperTone: modernPaperTone.value,
    fontSizePt: modernFontSize.value,
    sealText: gujiSealText.value,
    includeIndex: includeIndex.value && isBookSectionEnabled(bookConfig.value.sections, 'index'),
    forExport: true,
  })
  downloadTextFile('html', cleanHtml, 'text/html;charset=utf-8', '现代谱书 HTML 已下载，可离线打开并打印', '-现代谱书')
}

function exportGuji() {
  if (!bookModel.value) return
  downloadTextFile('html', gujiHtml.value, 'text/html;charset=utf-8', '古籍 HTML 已下载，可离线打开并打印', '-古籍竖排')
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
              variant="outline"
              size="sm"
              class="tone-focus h-8 rounded-tone-sm px-2.5 text-xs"
              type="button"
              data-testid="download-modern"
              @click="exportModernHtml"
            >
              <AppIcon name="download" :size="14" :stroke-width="1.8" />
              <span>下载 HTML</span>
            </Button>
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
        <!-- Canvas-matched Floating Toolbar (top-left glass pill) -->
        <div
          class="book-float-toolbar absolute top-3 left-3 z-[25] flex max-w-[calc(100%-24px)] flex-wrap items-center gap-2"
          role="toolbar"
          aria-label="出版配置工具"
        >
          <div
            class="inline-flex h-9 items-center gap-0.5 rounded-xl border border-border/80 bg-card/95 p-1 shadow-xs backdrop-blur-md"
            role="group"
            aria-label="左侧配置分页"
          >
            <button
              v-for="key in ['layout', 'rules', 'sections'] as const"
              :key="key"
              type="button"
              :class="[
                toolbarBtnBase,
                sidebarOpen && sidebarTab === key && 'tool-btn--active bg-muted font-medium text-foreground',
              ]"
              :aria-pressed="sidebarOpen && sidebarTab === key"
              :data-testid="`sidebar-tab-${key}`"
              @click="toggleSidebarTab(key)"
            >
              <LayoutPanelLeft v-if="key === 'layout'" class="size-3.5" />
              <FileText v-else-if="key === 'rules'" class="size-3.5" />
              <BookOpen v-else class="size-3.5" />
              <span>{{ sidebarTabMeta[key].label }}</span>
            </button>
          </div>
        </div>

        <!-- Canvas-matched Collapsible Floating Card -->
        <Transition name="float-panel">
          <aside
            v-show="sidebarOpen"
            class="book-float-panel absolute top-14 bottom-4 left-3 z-[24] flex w-[min(320px,calc(100%-24px))] flex-col overflow-hidden rounded-xl border border-border/80 bg-card/98 shadow-md backdrop-blur-md"
            aria-label="出版参数配置"
            @mousedown.stop
            @wheel.stop
          >
            <header class="flex shrink-0 items-center justify-between gap-2 border-b border-border/70 px-4 py-3">
              <h2 class="m-0 text-sm font-semibold text-foreground">{{ sidebarTabMeta[sidebarTab].title }}</h2>
              <div class="flex items-center gap-1">
                <button
                  class="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border-0 bg-transparent px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                  type="button"
                  title="恢复当前页签默认设置"
                  @click="resetActiveSidebarSection"
                >
                  <RotateCcw class="size-3" />
                  <span>恢复默认</span>
                </button>
                <button
                  class="inline-flex size-7 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                  type="button"
                  aria-label="关闭"
                  title="收起面板以全屏预览"
                  @click="sidebarOpen = false"
                >
                  <X class="size-4" />
                </button>
              </div>
            </header>

            <!-- Summary Strip -->
            <div class="flex shrink-0 items-center justify-between gap-2 border-b border-border bg-muted/20 px-4 py-2 text-xs tabular-nums text-muted-foreground">
              <span aria-label="族谱数据统计">{{ colophonSummary }}</span>
              <span v-if="!sampleId && configSaveState === 'saving'" class="text-xs text-muted-foreground">保存中...</span>
              <span v-else-if="!sampleId && configSaveState === 'saved'" class="inline-flex items-center gap-1 text-xs text-muted-foreground">
                <span class="size-1.5 rounded-full bg-primary" aria-hidden="true" />
                <span>已存云端</span>
              </span>
              <span v-else-if="!sampleId && configSaveState === 'error'" class="text-xs text-destructive">未同步</span>
            </div>

            <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain">
              <BookConfigTabs
                v-if="sidebarTab !== 'layout'"
                :config="bookConfig"
                :panelMode="sidebarTab"
                @update:config="updateBookConfig"
              />

              <BookLayoutPanel
                v-else
                :activeTab="activeTab"
                :config="bookConfig"
                :markdownLength="markdown.length"
                :peopleCount="peopleCount"
                :familyCount="familyCount"
                :omittedMarriedOutCount="bookModel.omittedMarriedOutCount"
                :proofreadMode="proofreadMode"
                :proofreadOnlyChanged="proofreadOnlyChanged"
                :diffLoading="diffLoading"
                :diffSummary="diffSummary"
                @update:config="updateBookConfig"
                @update:proofread-mode="proofreadMode = $event"
                @update:proofread-only-changed="proofreadOnlyChanged = $event"
              />
            </div>
          </aside>
        </Transition>

        <!-- Right Preview Stage -->
        <div class="relative flex min-h-0 min-w-0 flex-1 flex-col bg-background">
          <!-- 现代谱书 iframe 预览 -->
          <template v-if="activeTab === 'modern'">
            <iframe
              ref="modernFrame"
              class="h-full w-full flex-1 border-0 bg-background"
              data-testid="modern-preview-frame"
              title="现代中式谱书预览"
              sandbox="allow-same-origin allow-modals"
              :srcdoc="modernInitialSrcdoc"
              @load="handleModernFrameLoad"
            />
          </template>

          <!-- 古籍竖排 iframe 预览 -->
          <template v-else-if="activeTab === 'guji'">
            <iframe
              ref="gujiFrame"
              class="h-full w-full flex-1 border-0 bg-background"
              data-testid="guji-preview-frame"
              title="古籍竖排预览"
              sandbox="allow-same-origin allow-modals"
              :srcdoc="gujiInitialSrcdoc"
              @load="handleGujiFrameLoad"
            />
          </template>

          <!-- 渲染后的文稿预览 -->
          <div v-else class="flex-1 overflow-y-auto px-5 py-6 sm:px-10 sm:py-8">
            <BookDraftPreview
              :model="bookModel"
              :proofreadMode="proofreadMode"
              :proofreadOnlyChanged="proofreadOnlyChanged"
              :diffSummary="diffSummary"
              @edit-person="openPersonOverrideEditor"
              @edit-front-matter="openFrontMatterEditor"
            />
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

      <BookOverrideDialogs
        :editingPersonEntry="editingPersonEntry"
        :editingAutoBiography="editingAutoBiography"
        :editingDraftText="editingDraftText"
        :editingFrontMatter="editingFrontMatter"
        :fmDraft="fmDraft"
        @update:editing-draft-text="editingDraftText = $event"
        @update:fm-draft="fmDraft = $event"
        @close-person="closePersonOverrideEditor"
        @save-person="savePersonOverride"
        @reset-person="resetPersonOverride"
        @close-front-matter="closeFrontMatterEditor"
        @save-front-matter="saveFrontMatterOverride"
        @reset-front-matter="resetFrontMatterOverride"
      />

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
