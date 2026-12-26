<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import {
  createStarterPublication,
  DEFAULT_PUBLICATION_SETTINGS,
  type LocalMediaPhoto,
  type Person,
  type PublicationData,
  type PublicationDocumentRecord,
  type PublicationMetaSummary,
} from '@guiyuan/core'
import { createDesktopAdapter } from './adapters'
import { ensureStarterPublication } from './adapters/indexedDbAdapter'
import CanvasWorkspace from './components/CanvasWorkspace.vue'
import ExportWorkspace from './components/ExportWorkspace.vue'
import GalleryWorkspace from './components/GalleryWorkspace.vue'
import PersonInspector from './components/PersonInspector.vue'
import { parseDraftPackageJson } from './domain/exporters'
import {
  addChildToPerson,
  addSpouseToPerson,
  deletePersonFromPublication,
  updatePersonFields,
} from './domain/operations'

type TabId = 'canvas' | 'gallery' | 'export'
type ThemeId = 'paper' | 'warm' | 'ink'

const adapter = createDesktopAdapter()
const summaries = ref<PublicationMetaSummary[]>([])
const activeRecord = ref<PublicationDocumentRecord | null>(null)
const photos = ref<LocalMediaPhoto[]>([])
const selectedPersonId = ref<string | null>(null)
const activeTab = ref<TabId>('canvas')
const theme = ref<ThemeId>('paper')
const saveIndicator = ref('已本地保存')
const toastMessage = ref('')

const undoStack = ref<PublicationData[]>([])
const redoStack = ref<PublicationData[]>([])

let saveTimer: ReturnType<typeof setTimeout> | null = null
let loadGen = 0

const storageBadge = computed(() => (adapter.kind === 'tauri-sqlite' ? 'SQLite 本地库' : '浏览器本地预览'))

function showToast(msg: string) {
  toastMessage.value = msg
  setTimeout(() => {
    if (toastMessage.value === msg) toastMessage.value = ''
  }, 2600)
}

function applyTheme(next: ThemeId) {
  theme.value = next
  document.documentElement.dataset.theme = next
  try {
    localStorage.setItem('guiyuan_desktop_theme', next)
  } catch {
    // Ignore storage error.
  }
}

async function openPublication(id: string) {
  const gen = ++loadGen
  const record = await adapter.loadPublication(id)
  if (gen !== loadGen) return
  activeRecord.value = record
  undoStack.value = []
  redoStack.value = []
  selectedPersonId.value = Object.keys(record.publication.people)[0] ?? null
  photos.value = await adapter.listPhotos(id)
  saveIndicator.value = '已本地保存'
}

async function refreshListAndOpen(preferredId?: string) {
  summaries.value = await ensureStarterPublication(adapter)
  const targetId = preferredId ?? activeRecord.value?.id ?? summaries.value[0]?.id
  if (targetId && summaries.value.some(s => s.id === targetId)) {
    await openPublication(targetId)
  } else if (summaries.value[0]) {
    await openPublication(summaries.value[0].id)
  }
}

function scheduleSave() {
  if (!activeRecord.value) return
  saveIndicator.value = '保存中…'
  if (saveTimer) clearTimeout(saveTimer)
  const currentId = activeRecord.value.id
  const snapshotPub = JSON.parse(JSON.stringify(activeRecord.value.publication)) as PublicationData
  const snapshotSettings = JSON.parse(JSON.stringify(activeRecord.value.settings))
  saveTimer = setTimeout(async () => {
    try {
      const saved = await adapter.savePublication(currentId, snapshotPub, snapshotSettings)
      if (activeRecord.value?.id === currentId) {
        activeRecord.value.revision = saved.revision
        activeRecord.value.updatedAt = saved.updatedAt
        saveIndicator.value = `已保存 v${saved.revision}`
      }
      summaries.value = await adapter.listPublications()
    } catch (err) {
      saveIndicator.value = '保存失败'
      showToast(err instanceof Error ? err.message : '保存失败')
    }
  }, 320)
}

function commitPublicationChange(nextPub: PublicationData, nextSelected?: string | null) {
  if (!activeRecord.value) return
  undoStack.value = [...undoStack.value.slice(-39), JSON.parse(JSON.stringify(activeRecord.value.publication))]
  redoStack.value = []
  activeRecord.value = {
    ...activeRecord.value,
    publication: nextPub,
  }
  if (nextSelected !== undefined) {
    selectedPersonId.value = nextSelected
  }
  scheduleSave()
}

function handleUndo() {
  if (!activeRecord.value || undoStack.value.length === 0) return
  const prev = undoStack.value[undoStack.value.length - 1]
  undoStack.value = undoStack.value.slice(0, -1)
  redoStack.value = [...redoStack.value, JSON.parse(JSON.stringify(activeRecord.value.publication))]
  activeRecord.value = { ...activeRecord.value, publication: prev }
  scheduleSave()
}

function handleRedo() {
  if (!activeRecord.value || redoStack.value.length === 0) return
  const next = redoStack.value[redoStack.value.length - 1]
  redoStack.value = redoStack.value.slice(0, -1)
  undoStack.value = [...undoStack.value, JSON.parse(JSON.stringify(activeRecord.value.publication))]
  activeRecord.value = { ...activeRecord.value, publication: next }
  scheduleSave()
}

function handleUpdatePerson(personId: string, patch: Partial<Person>) {
  if (!activeRecord.value) return
  const next = updatePersonFields(activeRecord.value.publication, personId, patch)
  commitPublicationChange(next)
}

function handleAddSpouse(personId: string) {
  if (!activeRecord.value) return
  const { publication, newPersonId } = addSpouseToPerson(activeRecord.value.publication, personId)
  commitPublicationChange(publication, newPersonId)
}

function handleAddChild(personId: string) {
  if (!activeRecord.value) return
  const { publication, newPersonId } = addChildToPerson(activeRecord.value.publication, personId)
  commitPublicationChange(publication, newPersonId)
}

function handleDeletePerson(personId: string) {
  if (!activeRecord.value) return
  const { publication, nextSelectedId } = deletePersonFromPublication(activeRecord.value.publication, personId)
  commitPublicationChange(publication, nextSelectedId)
}

async function handleCreatePublication() {
  const index = summaries.value.length + 1
  const starter = createStarterPublication(`新家谱 ${index}`, '本地单机版')
  const created = await adapter.createPublication({
    title: starter.title,
    subtitle: starter.subtitle,
    publication: starter,
    settings: { ...DEFAULT_PUBLICATION_SETTINGS },
  })
  await refreshListAndOpen(created.id)
  showToast(`已创建「${created.publication.title}」`)
}

async function handleDeletePublication(id: string) {
  if (summaries.value.length <= 1) {
    showToast('至少保留一部族谱。')
    return
  }
  await adapter.deletePublication(id)
  await refreshListAndOpen()
  showToast('已删除族谱及其本地照片')
}

async function handleImportJson(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  try {
    const text = await file.text()
    const pkg = parseDraftPackageJson(text)
    const created = await adapter.createPublication({
      title: pkg.publication.title || file.name.replace(/\.json$/i, ''),
      subtitle: pkg.publication.subtitle,
      publication: pkg.publication,
      settings: pkg.settings,
    })
    await refreshListAndOpen(created.id)
    showToast(`已导入「${created.publication.title}」`)
  } catch (err) {
    showToast(err instanceof Error ? err.message : '导入 JSON 失败')
  } finally {
    input.value = ''
  }
}

async function handleAddPhoto(payload: {
  title: string
  caption: string
  takenAt: string
  mimeType: string
  dataUrl: string
  personIds: string[]
}) {
  if (!activeRecord.value) return
  await adapter.addPhoto({
    publicationId: activeRecord.value.id,
    ...payload,
  })
  photos.value = await adapter.listPhotos(activeRecord.value.id)
  showToast('已保存照片到本地')
}

async function handleDeletePhoto(photoId: string) {
  if (!activeRecord.value) return
  await adapter.deletePhoto(activeRecord.value.id, photoId)
  photos.value = await adapter.listPhotos(activeRecord.value.id)
}

function handleKeydown(event: KeyboardEvent) {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
    if (event.shiftKey) {
      event.preventDefault()
      handleRedo()
    } else {
      event.preventDefault()
      handleUndo()
    }
  } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') {
    event.preventDefault()
    handleRedo()
  }
}

onMounted(async () => {
  const savedTheme = localStorage.getItem('guiyuan_desktop_theme') as ThemeId | null
  if (savedTheme === 'paper' || savedTheme === 'warm' || savedTheme === 'ink') {
    applyTheme(savedTheme)
  } else {
    applyTheme('paper')
  }
  window.addEventListener('keydown', handleKeydown)
  await refreshListAndOpen()
})

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeydown)
  if (saveTimer) clearTimeout(saveTimer)
})
</script>

<template>
  <div class="desktop-shell">
    <aside class="sidebar">
      <div class="brand">
        <div class="brand-mark">归</div>
        <div>
          <div class="brand-title">归源 · 桌面版</div>
          <div class="brand-badge">{{ storageBadge }}</div>
        </div>
      </div>

      <div class="sidebar-actions">
        <button class="btn btn-primary" type="button" @click="handleCreatePublication">+ 新建族谱</button>
        <label class="btn">
          导入 JSON
          <input type="file" accept="application/json,.json" hidden @change="handleImportJson" />
        </label>
      </div>

      <div class="pub-list">
        <div
          v-for="item in summaries"
          :key="item.id"
          class="pub-item"
          :class="{ active: activeRecord?.id === item.id }"
          @click="openPublication(item.id)"
        >
          <div class="pub-item-main">
            <strong>{{ item.title }}</strong>
            <span class="pub-meta">{{ item.personCount }} 人 · v{{ item.revision }}</span>
          </div>
          <button
            v-if="summaries.length > 1"
            class="delete-icon"
            type="button"
            title="删除族谱"
            @click.stop="handleDeletePublication(item.id)"
          >
            ×
          </button>
        </div>
      </div>

      <div class="theme-switcher">
        <button
          v-for="t in ([['paper', '浅白'], ['warm', '宣纸'], ['ink', '墨黑']] as const)"
          :key="t[0]"
          type="button"
          class="theme-btn"
          :class="{ active: theme === t[0] }"
          @click="applyTheme(t[0])"
        >
          {{ t[1] }}
        </button>
      </div>
    </aside>

    <div class="workspace">
      <header v-if="activeRecord" class="topbar">
        <div class="topbar-title">
          <input
            class="title-input"
            :value="activeRecord.publication.title"
            @input="
              commitPublicationChange({
                ...activeRecord.publication,
                title: ($event.target as HTMLInputElement).value,
              })
            "
          />
          <span class="save-pill">{{ saveIndicator }}</span>
        </div>

        <nav class="tabs">
          <button class="tab-btn" :class="{ active: activeTab === 'canvas' }" type="button" @click="activeTab = 'canvas'">
            族谱画布
          </button>
          <button class="tab-btn" :class="{ active: activeTab === 'gallery' }" type="button" @click="activeTab = 'gallery'">
            家族相册 ({{ photos.length }})
          </button>
          <button class="tab-btn" :class="{ active: activeTab === 'export' }" type="button" @click="activeTab = 'export'">
            导出与备份
          </button>
        </nav>
      </header>

      <main v-if="activeRecord" class="main-body">
        <template v-if="activeTab === 'canvas'">
          <CanvasWorkspace
            :publication-id="activeRecord.id"
            :publication="activeRecord.publication"
            :settings="activeRecord.settings"
            :selected-person-id="selectedPersonId"
            :can-undo="undoStack.length > 0"
            :can-redo="redoStack.length > 0"
            @select="selectedPersonId = $event"
            @undo="handleUndo"
            @redo="handleRedo"
          />
          <PersonInspector
            :publication="activeRecord.publication"
            :person-id="selectedPersonId"
            @update="handleUpdatePerson"
            @add-spouse="handleAddSpouse"
            @add-child="handleAddChild"
            @delete="handleDeletePerson"
          />
        </template>

        <GalleryWorkspace
          v-else-if="activeTab === 'gallery'"
          :publication="activeRecord.publication"
          :photos="photos"
          @add-photo="handleAddPhoto"
          @delete-photo="handleDeletePhoto"
        />

        <ExportWorkspace
          v-else
          :publication="activeRecord.publication"
          :settings="activeRecord.settings"
        />
      </main>
    </div>

    <div v-if="toastMessage" class="toast">{{ toastMessage }}</div>
  </div>
</template>

<style scoped>
.desktop-shell {
  display: flex;
  height: 100vh;
  width: 100vw;
  overflow: hidden;
  background: var(--bg);
}

.sidebar {
  width: 248px;
  flex-shrink: 0;
  border-right: 1px solid var(--border);
  background: var(--surface);
  display: flex;
  flex-direction: column;
  padding: 14px;
  gap: 14px;
}

.brand {
  display: flex;
  align-items: center;
  gap: 10px;
}

.brand-mark {
  width: 34px;
  height: 34px;
  border-radius: 9px;
  background: var(--primary);
  color: var(--primary-fg);
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: 700;
  font-size: 16px;
}

.brand-title {
  font-weight: 600;
  font-size: 15px;
}

.brand-badge {
  font-size: 11px;
  color: var(--text-muted);
}

.sidebar-actions {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 8px;
}

.pub-list {
  flex: 1;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.pub-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 9px 10px;
  border-radius: 9px;
  border: 1px solid transparent;
  cursor: pointer;
}

.pub-item:hover {
  background: var(--surface-hover);
}

.pub-item.active {
  background: var(--bg-subtle);
  border-color: var(--border);
}

.pub-item-main {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.pub-item-main strong {
  font-size: 13px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.pub-meta {
  font-size: 11px;
  color: var(--text-muted);
}

.delete-icon {
  border: none;
  background: transparent;
  color: var(--text-muted);
  cursor: pointer;
  font-size: 16px;
  padding: 2px 6px;
  border-radius: 6px;
}

.delete-icon:hover {
  color: var(--danger);
  background: var(--surface-hover);
}

.theme-switcher {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 6px;
  padding-top: 10px;
  border-top: 1px solid var(--border);
}

.theme-btn {
  padding: 6px;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--bg-subtle);
  font-size: 12px;
  cursor: pointer;
}

.theme-btn.active {
  background: var(--primary);
  color: var(--primary-fg);
  border-color: var(--primary);
}

.workspace {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.topbar {
  height: 54px;
  flex-shrink: 0;
  border-bottom: 1px solid var(--border);
  background: var(--surface);
  padding: 0 18px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.topbar-title {
  display: flex;
  align-items: center;
  gap: 10px;
}

.title-input {
  border: 1px solid transparent;
  background: transparent;
  font-size: 15px;
  font-weight: 600;
  padding: 4px 8px;
  border-radius: 6px;
  width: 240px;
}

.title-input:hover,
.title-input:focus {
  border-color: var(--border);
  background: var(--bg-subtle);
  outline: none;
}

.save-pill {
  font-size: 12px;
  color: var(--text-muted);
}

.tabs {
  display: flex;
  gap: 6px;
}

.tab-btn {
  padding: 7px 14px;
  border-radius: 8px;
  border: 1px solid transparent;
  background: transparent;
  cursor: pointer;
  font-size: 13px;
  font-weight: 500;
  color: var(--text-muted);
}

.tab-btn:hover {
  background: var(--surface-hover);
  color: var(--text);
}

.tab-btn.active {
  background: var(--bg-subtle);
  border-color: var(--border);
  color: var(--text);
}

.main-body {
  flex: 1;
  min-height: 0;
  display: flex;
}

.toast {
  position: fixed;
  bottom: 20px;
  left: 50%;
  transform: translateX(-50%);
  padding: 9px 16px;
  border-radius: 10px;
  background: var(--primary);
  color: var(--primary-fg);
  font-size: 13px;
  box-shadow: 0 8px 24px rgba(15, 23, 42, 0.2);
  z-index: 200;
}
</style>
