<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { getPublication } from '../api/publication'
import AppSelect, { type AppSelectOption } from '../components/AppSelect.vue'
import DarkModeToggle from '../components/DarkModeToggle.vue'
import {
  buildGujiHtmlFromBookModel,
  type GujiBorderStyle,
  type GujiPaperSize,
} from '../features/book-editor/bookGujiHtmlExport'
import { buildPublicationBookModel, type PublicationBookModel } from '../features/book-editor/bookModel'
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

const route = useRoute()
const router = useRouter()
const publicationId = computed(() => Number(route.params.publicationId))
const loading = ref(true)
const loadError = ref('')
const actionError = ref('')
const message = ref('')
const publication = ref<PublicationData | null>(null)
const activeTab = ref<ExportMode>('markdown')

const typstViewMode = ref<TypstViewMode>('preview')
const typstPaper = ref<TypstPaperSize>('a4')
const typstAccent = ref<TypstAccentStyle>('vermilion')
const includeIndex = ref(true)
const modernFrame = ref<HTMLIFrameElement | null>(null)
const modernReady = ref(false)

const gujiStyle = ref<GujiBorderStyle>('zhusilan')
const gujiPaper = ref<GujiPaperSize>('a4')
const showFishTail = ref(true)
const gujiFrame = ref<HTMLIFrameElement | null>(null)
const gujiReady = ref(false)

// 仅遍历一次谱书数据模型；三个格式渲染器按需惰性派生。
const bookResult = computed<{ model: PublicationBookModel | null; error: string }>(() => {
  if (!publication.value) return { model: null, error: '' }
  try {
    return { model: buildPublicationBookModel(publication.value), error: '' }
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
  [activeTab, gujiStyle, gujiPaper, showFishTail],
  () => {
    gujiReady.value = false
    actionError.value = ''
    message.value = ''
  },
  { flush: 'sync' },
)

watch(
  [activeTab, typstViewMode, typstPaper, typstAccent, includeIndex],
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

function back() {
  router.push(`/publication/${publicationId.value}`)
}

function sanitizeFileName(value: string): string {
  return value.replace(/[\\/:*?"<>|$`!\r\n]/g, '-').trim() || '族谱'
}

function onTabKeydown(event: KeyboardEvent, index: number) {
  let next: number
  if (event.key === 'ArrowRight') next = (index + 1) % tabs.length
  else if (event.key === 'ArrowLeft') next = (index + tabs.length - 1) % tabs.length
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
    <header class="export-header">
      <div class="header-left">
        <button class="back-button" type="button" title="返回族谱" data-testid="back-publication" @click="back">
          ← 返回
        </button>
        <span class="header-divider" aria-hidden="true"></span>
        <h1>{{ publication?.title || "族谱出版工作台" }}</h1>
        <div v-if="publication" class="header-stats" aria-label="族谱数据统计">
          <span><strong>{{ peopleCount }}</strong>人物</span>
          <span><strong>{{ familyCount }}</strong>家庭关系</span>
          <span><strong>{{ publication.revision ?? 0 }}</strong>修订版本</span>
        </div>
      </div>

      <div v-if="publication && !loading && !loadError" class="export-tabs" role="tablist" aria-label="出版格式">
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
        <DarkModeToggle />
      </div>
    </header>

    <section v-if="loading" class="state" role="status">正在加载族谱数据...</section>
    <section v-else-if="loadError" class="state state--error" role="alert">{{ loadError }}</section>
    <section
      v-else-if="publication"
      :id="`export-panel-${activeTab}`"
      class="studio-body"
      role="tabpanel"
      :aria-labelledby="`export-tab-${activeTab}`"
      tabindex="0"
    >
      <p v-if="bookError" class="feedback feedback--error" role="alert" data-testid="book-error">
        {{ bookError }}。请在世系工作台核对世代关系后重试。
      </p>
      <template v-else-if="bookModel">
        <template v-if="activeTab === 'markdown'">
          <div class="export-toolbar">
            <div class="toolbar-meta">
              <span class="toolbar-desc">按世代与人物整理的正文草稿，供 Word、WPS、Typora 或 Obsidian 校订。</span>
              <span v-if="markdown.length > markdownPreview.length" class="preview-limit">
                共 {{ markdown.length }} 字（预览前 {{ markdownPreview.length }} 字）
              </span>
            </div>
            <div class="toolbar-actions">
              <button class="button button--primary" type="button" data-testid="download-markdown" @click="exportMarkdown">
                下载 Markdown
              </button>
            </div>
          </div>
          <div class="stage-wrap stage-wrap--source">
            <pre class="markdown-preview source-preview">{{ markdownPreview }}</pre>
          </div>
        </template>

        <template v-else-if="activeTab === 'typst'">
          <div class="export-toolbar">
            <div class="export-options">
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
              <div class="option-control">
                <span class="option-label">开本</span>
                <div class="select-wrap">
                  <AppSelect v-model="typstPaper" variant="compact" :options="paperOptions" data-testid="typst-paper" />
                </div>
              </div>
              <div class="option-control">
                <span class="option-label">配色</span>
                <div class="select-wrap">
                  <AppSelect
                    v-model="typstAccent"
                    variant="compact"
                    :options="typstAccentOptions"
                    data-testid="typst-accent"
                  />
                </div>
              </div>
              <button
                type="button"
                role="switch"
                class="toggle-pill"
                :class="{ 'is-on': includeIndex }"
                :aria-checked="includeIndex"
                data-testid="typst-index"
                @click="includeIndex = !includeIndex"
              >
                <span class="toggle-pill__dot" aria-hidden="true"></span>
                <span>附人名索引</span>
              </button>
            </div>
            <div class="toolbar-actions">
              <button
                v-if="typstViewMode === 'source'"
                class="button"
                type="button"
                data-testid="copy-typst-command"
                @click="copyCompileCommand"
              >
                复制编译命令
              </button>
              <button class="button" type="button" data-testid="download-typst" @click="exportTypst">下载 .typ 源码</button>
              <button
                v-if="typstViewMode === 'preview'"
                class="button button--primary"
                type="button"
                data-testid="print-modern"
                :disabled="!modernReady"
                @click="printModern"
              >
                打印 / 存为 PDF
              </button>
            </div>
          </div>

          <div v-if="typstViewMode === 'preview'" class="stage-wrap">
            <p v-if="!modernReady" class="stage-status" role="status">正在渲染现代谱书预览...</p>
            <iframe
              ref="modernFrame"
              class="book-preview-frame"
              data-testid="typst-preview-frame"
              title="现代中式谱书预览"
              sandbox="allow-same-origin allow-modals"
              :srcdoc="modernPreviewHtml"
              @load="modernReady = true"
            />
          </div>
          <div v-else class="stage-wrap stage-wrap--source">
            <div class="source-bar">
              <span>本地编译命令：<code>{{ compileCommand }}</code></span>
              <span v-if="typst.length > typstPreview.length" class="preview-limit">
                共 {{ typst.length }} 字（预览前 {{ typstPreview.length }} 字）
              </span>
            </div>
            <pre class="typst-preview source-preview">{{ typstPreview }}</pre>
          </div>
        </template>

        <template v-else>
          <div class="export-toolbar">
            <div class="export-options">
              <div class="option-control">
                <span class="option-label">栏线</span>
                <div class="select-wrap select-wrap--wide">
                  <AppSelect
                    v-model="gujiStyle"
                    variant="compact"
                    :options="gujiStyleOptions"
                    data-testid="guji-style"
                  />
                </div>
              </div>
              <div class="option-control">
                <span class="option-label">开本</span>
                <div class="select-wrap">
                  <AppSelect v-model="gujiPaper" variant="compact" :options="paperOptions" data-testid="guji-paper" />
                </div>
              </div>
              <button
                type="button"
                role="switch"
                class="toggle-pill"
                :class="{ 'is-on': showFishTail }"
                :aria-checked="showFishTail"
                data-testid="guji-fish-tail"
                @click="showFishTail = !showFishTail"
              >
                <span class="toggle-pill__dot" aria-hidden="true"></span>
                <span>版心双鱼尾</span>
              </button>
            </div>
            <div class="toolbar-actions">
              <button class="button" type="button" data-testid="download-guji" @click="exportGuji">下载古籍 HTML</button>
              <button
                class="button button--primary"
                type="button"
                data-testid="print-guji"
                :disabled="!gujiReady"
                @click="printGuji"
              >
                打印 / 存为竖排 PDF
              </button>
            </div>
          </div>

          <div class="stage-wrap">
            <p v-if="!gujiReady" class="stage-status" role="status">正在准备古籍竖排预览...</p>
            <iframe
              ref="gujiFrame"
              class="book-preview-frame guji-preview-frame"
              data-testid="guji-preview-frame"
              title="古籍竖排预览"
              sandbox="allow-same-origin allow-modals"
              :srcdoc="gujiHtml"
              @load="gujiReady = true"
            />
          </div>
        </template>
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

.export-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  height: 56px;
  padding: 0 20px;
  flex-shrink: 0;
  background: var(--color-neutral-1);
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
.back-button:hover { color: var(--color-accent); background: var(--color-neutral-2); }

.header-divider {
  width: 1px;
  height: 16px;
  background: var(--color-neutral-4);
  flex-shrink: 0;
}

.export-header h1 {
  margin: 0;
  font-size: var(--text-copy-15);
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 240px;
}

.header-stats {
  display: flex;
  align-items: center;
  gap: 12px;
  padding-left: 8px;
  color: var(--color-neutral-7);
  font-size: var(--text-label-12);
  white-space: nowrap;
}
.header-stats strong {
  margin-right: 4px;
  color: var(--color-neutral-9);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.export-tabs {
  display: flex;
  align-items: stretch;
  gap: 20px;
  height: 100%;
  flex-shrink: 0;
}
.export-tabs button {
  padding: 0 4px;
  border: 0;
  border-bottom: 2px solid transparent;
  background: transparent;
  color: var(--color-neutral-7);
  font-size: var(--text-copy-13);
  font-weight: 600;
  white-space: nowrap;
  cursor: pointer;
}
.export-tabs button:hover { color: var(--color-neutral-10); }
.export-tabs button[aria-selected="true"] { border-bottom-color: var(--color-accent); color: var(--color-accent); }

.header-right {
  display: flex;
  align-items: center;
  flex-shrink: 0;
}

.studio-body {
  position: relative;
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-height: 0;
}

.export-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 20px;
  flex-shrink: 0;
  background: var(--color-neutral-1);
  border-bottom: 1px solid var(--color-card-stroke);
}

.toolbar-meta {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}
.toolbar-desc { color: var(--color-neutral-7); font-size: var(--text-copy-13); }
.preview-limit { color: var(--color-neutral-7); font-size: var(--text-label-12); white-space: nowrap; }

.export-options,
.toolbar-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
}

.segmented {
  display: inline-flex;
  padding: 4px;
  border: 1px solid var(--color-neutral-4);
  border-radius: var(--radius-md);
  background: var(--color-neutral-2);
  gap: 4px;
}
.segmented__btn {
  min-height: 28px;
  padding: 4px 12px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--color-neutral-7);
  font-size: var(--text-copy-13);
  font-weight: 600;
  cursor: pointer;
}
.segmented__btn:hover { color: var(--color-neutral-10); }
.segmented__btn.is-active {
  background: var(--color-neutral-1);
  color: var(--color-accent);
  box-shadow: var(--shadow-ring);
}

.option-control { display: inline-flex; align-items: center; gap: 8px; font-size: var(--text-copy-13); }
.option-label { color: var(--color-neutral-7); font-size: var(--text-copy-13); white-space: nowrap; }
.select-wrap { min-width: 124px; }
.select-wrap--wide { min-width: 168px; }

.toggle-pill {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 36px;
  padding: 4px 12px;
  border: 1px solid var(--color-neutral-4);
  border-radius: var(--radius-xl);
  background: var(--color-neutral-1);
  color: var(--color-neutral-7);
  font-size: var(--text-copy-13);
  font-weight: 500;
  cursor: pointer;
}
.toggle-pill:hover { border-color: var(--color-accent); color: var(--color-neutral-10); }
.toggle-pill.is-on {
  border-color: var(--color-accent);
  background: var(--color-accent-muted);
  color: var(--color-accent);
}
.toggle-pill__dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--color-neutral-5);
}
.toggle-pill.is-on .toggle-pill__dot { background: var(--color-accent); }

.button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 36px;
  padding: 4px 14px;
  border: 1px solid var(--color-neutral-4);
  border-radius: var(--radius-md);
  background: var(--color-neutral-1);
  color: var(--color-neutral-9);
  font-size: var(--text-copy-13);
  font-weight: 600;
  line-height: var(--leading-label);
  cursor: pointer;
}
.button:hover { border-color: var(--color-accent); }
.button--primary { border-color: var(--color-accent); background: var(--color-accent); color: var(--color-text-on-accent); }
.button--primary:hover { background: var(--color-accent-deep); }
.button:disabled { opacity: 0.5; cursor: wait; }
button:focus-visible, [role="tabpanel"]:focus-visible { outline: 2px solid var(--color-accent); outline-offset: 2px; }

.stage-wrap {
  position: relative;
  display: flex;
  flex-direction: column;
  flex: 1 1 auto;
  min-height: 0;
  background: var(--color-neutral-2);
}
.stage-wrap--source {
  padding: 16px 24px;
  overflow: hidden;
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
  background: var(--color-neutral-2);
}

.source-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
  color: var(--color-neutral-7);
  font-size: var(--text-copy-13);
}
.source-bar code {
  padding: 4px 8px;
  border-radius: var(--radius-sm);
  background: var(--color-neutral-1);
  color: var(--color-neutral-9);
  font-family: var(--font-mono);
}
.source-preview {
  flex: 1 1 auto;
  min-height: 0;
  margin: 0;
  overflow: auto;
  padding: 20px 24px;
  border: 1px solid var(--color-neutral-4);
  border-radius: var(--radius-md);
  background: var(--color-neutral-1);
  color: var(--color-neutral-8);
  font-family: var(--font-mono);
  font-size: var(--text-copy-14);
  line-height: 1.8;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.floating-feedback {
  position: fixed;
  right: 20px;
  bottom: 20px;
  z-index: var(--z-toast);
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-width: 460px;
}
.feedback {
  margin: 0;
  padding: 12px 16px;
  border: 1px solid var(--color-neutral-4);
  border-radius: var(--radius-md);
  background: var(--color-neutral-1);
  box-shadow: var(--shadow-float);
  color: var(--color-neutral-8);
  font-size: var(--text-copy-13);
  line-height: var(--leading-copy);
  overflow-wrap: anywhere;
}
.feedback--error { border-color: var(--color-error-border); background: var(--color-error-bg); color: var(--color-error-text); }

.state { display: grid; flex: 1 1 auto; padding: 24px; place-items: center; color: var(--color-neutral-7); }
.state--error { color: var(--color-error-text); }

@media (max-width: 960px) {
  .header-stats { display: none; }
  .export-header { flex-wrap: wrap; height: auto; padding: 8px 16px; }
  .export-tabs { order: 3; width: 100%; height: 40px; }
}
</style>
