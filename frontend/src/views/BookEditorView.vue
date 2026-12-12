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
              打印提示：在打印窗口选择「另存为 PDF」并关闭浏览器默认页眉页脚，即可输出完整筒子叶线装版式。
            </p>
            <p v-else-if="activeTab === 'typst'" class="sidebar-tip">
              打印提示：可直接点右上角「打印 / PDF」出图，也可下载 .typ 源码在本地用 Typst 编译器生成矢量印刷 PDF。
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
                @load="modernReady = true"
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
              @load="gujiReady = true"
            />
          </template>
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

.floating-feedback {
  position: fixed;
  right: 20px;
  bottom: 20px;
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
