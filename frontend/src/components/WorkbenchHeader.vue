<script setup lang="ts">
import {
  ArrowLeft,
  BarChart3,
  BookOpen,
  ChevronDown,
  Clock,
  Download,
  FileDown,
  FileText,
  FileUp,
  History,
  Settings,
  Upload,
  Users,
} from 'lucide-vue-next'
import { computed, inject, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { cn } from '@/lib/utils'
import ExportDialog from '../features/export/ExportDialog.vue'
import type { ThemeMode } from '../features/export/exportTheme'
import type { PngExportQuality } from '../features/export/publicationExport'
import GedcomImportDialog from '../features/gedcom/GedcomImportDialog.vue'
import { SYNC_STATUS_LABELS, type SyncStatus } from '../lib/syncStatusCopy'
import { PUBLICATION_CONTEXT_KEY, type PublicationContext } from '../types/family'
import AccountSettingsDialog from './AccountSettingsDialog.vue'
import BaseButton from './BaseButton.vue'
import BaseDialog from './BaseDialog.vue'
import CollaboratorManager from './CollaboratorManager.vue'
import DarkModeToggle from './DarkModeToggle.vue'
import UserAvatar from './UserAvatar.vue'

type WorkbenchHeaderContext = PublicationContext

const fileInputRef = ref<HTMLInputElement | null>(null)
const showExportDialog = ref(false)
const showGedcomImport = ref(false)
const showCollabDialog = ref(false)
const showSettingsDialog = ref(false)
const headerRoot = ref<HTMLElement | null>(null)
const activeMenu = ref<'views' | 'research' | 'export' | null>(null)

const route = useRoute()
const router = useRouter()
const context = inject<WorkbenchHeaderContext | null>(PUBLICATION_CONTEXT_KEY, null)

const isOwner = computed(() => context?.currentAccessRole?.value === 'OWNER')
const isReadOnly = computed(() => props.readOnly ?? context?.isReadOnly?.value === true)
const isSamplePreview = computed(() => Boolean(context?.sampleId?.value))
const publicationTitle = computed(() => {
  const title = context?.pub?.publication?.title
  return typeof title === 'string' && title.trim() ? title.trim() : '未命名族谱'
})
const roleLabel = computed(() => {
  if (isSamplePreview.value) return '范本预览'
  switch (context?.currentAccessRole?.value) {
    case 'OWNER':
      return '所有者'
    case 'EDITOR':
      return '编辑者'
    case 'VIEWER':
      return '只读'
    default:
      return '协作者'
  }
})
const roleDetail = computed(() =>
  isSamplePreview.value ? '范本预览' : `${roleLabel.value}${isReadOnly.value ? '（只读）' : ''}`,
)
const syncStatusLabel = computed(() => (isSamplePreview.value ? '内置范本' : SYNC_STATUS_LABELS[props.syncStatus]))
const draftDescriptor = computed(() => {
  if (isSamplePreview.value) return '内置只读范本'
  const name = props.fileName.trim()
  if (name) return name
  return props.nativeFileAccess ? '未命名本地草稿' : '云端草稿'
})

const syncDotClass = computed(() => {
  switch (props.syncStatus) {
    case 'syncing':
      return 'bg-warning animate-pulse'
    case 'error':
    case 'conflict':
      return 'bg-destructive'
    case 'pending':
      return 'bg-warning'
    default:
      return 'bg-success'
  }
})

const personCount = computed(() => {
  const people = context?.pub?.publication?.people
  return people ? Object.keys(people).length : 0
})
const layoutWidth = computed(() => context?.pub?.layout?.value?.width || 0)
const layoutHeight = computed(() => context?.pub?.layout?.value?.height || 0)

function triggerFileInput() {
  fileInputRef.value?.click()
}

function handleExportShareHtml(options: { password?: string; theme?: ThemeMode }) {
  showExportDialog.value = false
  emit('export-share-html', options)
}

function handleExportPdf(options: { theme?: ThemeMode }) {
  showExportDialog.value = false
  emit('export-pdf', options)
}

const props = withDefaults(
  defineProps<{
    fileName?: string
    dirty?: boolean
    nativeFileAccess?: boolean
    currentUsername?: string
    syncStatus?: SyncStatus
    exporting?: boolean
    readOnly?: boolean
  }>(),
  {
    fileName: '',
    dirty: false,
    nativeFileAccess: false,
    currentUsername: '',
    syncStatus: 'saved',
    exporting: false,
    readOnly: undefined,
  },
)

const emit = defineEmits<{
  (event: 'import-json', payload: Event): void
  (event: 'open-file'): void
  (event: 'create-blank'): void
  (event: 'save-file'): void
  (event: 'save-file-as'): void
  (event: 'download-png', payload?: { theme?: ThemeMode; quality?: PngExportQuality } | ThemeMode): void
  (event: 'download-svg', theme?: ThemeMode): void
  (event: 'export-json'): void
  (event: 'export-share-html', payload: { password?: string; theme?: ThemeMode } | string): void
  (event: 'export-pdf', payload: { theme?: ThemeMode }): void
  (event: 'import-gedcom'): void
  (event: 'export-gedcom'): void
  (event: 'logout'): void
  (event: 'go-back'): void
  (event: 'view-stats'): void
  (event: 'view-timeline'): void
  (event: 'view-activity'): void
}>()

const userDropdownOpen = ref(false)

function closeTransientUi() {
  activeMenu.value = null
  userDropdownOpen.value = false
}

function toggleMenu(menu: 'views' | 'research' | 'export') {
  userDropdownOpen.value = false
  activeMenu.value = activeMenu.value === menu ? null : menu
}

function toggleUserDropdown() {
  activeMenu.value = null
  userDropdownOpen.value = !userDropdownOpen.value
}

function handleImportClick() {
  activeMenu.value = null
  triggerFileInput()
}

function openPublicationData() {
  closeTransientUi()
  const sampleId = context?.sampleId?.value
  if (sampleId) {
    router.push({ name: 'sample-book-editor', params: { sampleId } })
    return
  }
  router.push(`/book-editor/publication/${context?.serverPublicationId?.value ?? ''}`)
}

function openExportDialog() {
  activeMenu.value = null
  showExportDialog.value = true
}

function openCollaboratorDialog() {
  closeTransientUi()
  showCollabDialog.value = true
}

function openAccountSettings() {
  closeTransientUi()
  showSettingsDialog.value = true
}

function handleGedcomImported() {
  // Handled inside GedcomImportDialog
}

function handleDocumentClick(event: MouseEvent) {
  const target = event.target as Node | null
  if (!target || !headerRoot.value) return
  if (!headerRoot.value.contains(target)) {
    closeTransientUi()
  }
}

function handleDocumentKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    closeTransientUi()
  }
}

onMounted(() => {
  document.addEventListener('click', handleDocumentClick, { capture: true })
  document.addEventListener('keydown', handleDocumentKeydown)
})

onBeforeUnmount(() => {
  document.removeEventListener('click', handleDocumentClick, { capture: true })
  document.removeEventListener('keydown', handleDocumentKeydown)
})
</script>

<template>
  <header
    ref="headerRoot"
    class="topbar relative z-30 flex min-h-12 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border bg-card px-3 py-1.5 text-foreground sm:px-4"
  >
    <input
      ref="fileInputRef"
      type="file"
      accept=".json"
      class="hidden"
      @change="emit('import-json', $event)"
    />

    <!-- 左侧：返回 + 族谱标题 + 同步状态 -->
    <div class="flex min-w-0 items-center gap-2.5">
      <button
        type="button"
        class="topbar-title inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border border-transparent bg-transparent px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
        title="返回族谱列表"
        aria-label="返回族谱列表"
        @click="emit('go-back')"
      >
        <ArrowLeft class="size-3.5" />
        <span class="hidden sm:inline">返回</span>
      </button>

      <span class="h-4 w-px bg-border" aria-hidden="true" />

      <div class="flex min-w-0 items-center gap-2">
        <span class="truncate font-serif text-sm font-semibold text-foreground sm:text-[15px]">
          {{ publicationTitle }}
        </span>
        <span
          class="hidden text-xs text-muted-foreground lg:inline"
          :title="`${roleDetail} · ${draftDescriptor}`"
        >
          {{ roleDetail }}
        </span>
        <span
          class="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border/80 bg-muted/40 px-2 py-0.5 text-[11px] text-muted-foreground"
        >
          <span :class="cn('sync-dot size-1.5 rounded-full', `sync-dot--${syncStatus}`, syncDotClass)" :title="syncStatusLabel" />
          <span class="topbar__status-text">{{ syncStatusLabel }}</span>
        </span>
      </div>
    </div>

    <!-- 右侧：克制 ghost 工具组 + 协作者 + 主题 + 用户 -->
    <div class="flex flex-wrap items-center gap-1" aria-label="工作台操作">
      <div class="flex flex-wrap items-center gap-0.5" role="group" aria-label="谱系工具">
        <div class="relative">
          <BaseButton
            size="sm"
            variant="ghost"
            class="dropdown-trigger"
            aria-haspopup="menu"
            :aria-expanded="activeMenu === 'views'"
            @click="toggleMenu('views')"
          >
            视图
            <ChevronDown class="size-3.5 opacity-65" />
          </BaseButton>
          <div
            v-if="activeMenu === 'views'"
            class="dropdown-menu absolute top-[calc(100%+6px)] right-0 z-[2100] min-w-[156px] rounded-xl border border-border bg-popover p-1 text-popover-foreground shadow-lg"
            role="menu"
          >
            <button
              class="flex w-full cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-left text-[13px] text-foreground transition-colors hover:bg-accent"
              type="button"
              @click="activeMenu = null; emit('view-timeline')"
            >
              <Clock class="size-4 text-muted-foreground" />
              大事年表
            </button>
            <button
              class="flex w-full cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-left text-[13px] text-foreground transition-colors hover:bg-accent"
              type="button"
              @click="activeMenu = null; emit('view-stats')"
            >
              <BarChart3 class="size-4 text-muted-foreground" />
              族谱统计
            </button>
            <div class="my-1 h-px bg-border/70" />
            <button
              class="flex w-full cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-left text-[13px] text-foreground transition-colors hover:bg-accent"
              type="button"
              @click="activeMenu = null; emit('view-activity')"
            >
              <History class="size-4 text-muted-foreground" />
              协作动态
            </button>
          </div>
        </div>

        <div v-if="!isReadOnly" class="relative">
          <BaseButton
            size="sm"
            variant="ghost"
            class="dropdown-trigger"
            aria-haspopup="menu"
            :aria-expanded="activeMenu === 'research'"
            @click="toggleMenu('research')"
          >
            导入
            <ChevronDown class="size-3.5 opacity-65" />
          </BaseButton>
          <div
            v-if="activeMenu === 'research'"
            class="dropdown-menu absolute top-[calc(100%+6px)] right-0 z-[2100] min-w-[168px] rounded-xl border border-border bg-popover p-1 text-popover-foreground shadow-lg"
            role="menu"
          >
            <button
              class="flex w-full cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-left text-[13px] text-foreground transition-colors hover:bg-accent"
              type="button"
              @click="handleImportClick"
            >
              <Upload class="size-4 text-muted-foreground" />
              导入 JSON
            </button>
            <div class="my-1 h-px bg-border/70" />
            <button
              class="flex w-full cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-left text-[13px] text-foreground transition-colors hover:bg-accent"
              type="button"
              @click="activeMenu = null; showGedcomImport = true"
            >
              <FileUp class="size-4 text-muted-foreground" />
              导入 GEDCOM
            </button>
          </div>
        </div>

        <div class="relative">
          <BaseButton
            size="sm"
            variant="ghost"
            class="dropdown-trigger"
            aria-haspopup="menu"
            :aria-expanded="activeMenu === 'export'"
            @click="toggleMenu('export')"
          >
            导出
            <ChevronDown class="size-3.5 opacity-65" />
          </BaseButton>
          <div
            v-if="activeMenu === 'export'"
            class="dropdown-menu absolute top-[calc(100%+6px)] right-0 z-[2100] min-w-[184px] rounded-xl border border-border bg-popover p-1 text-popover-foreground shadow-lg"
            role="menu"
          >
            <button
              class="flex w-full cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-left text-[13px] text-foreground transition-colors hover:bg-accent"
              type="button"
              @click="openExportDialog"
            >
              <FileText class="size-4 text-muted-foreground" />
              导出图片与 HTML
            </button>
            <button
              class="flex w-full cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-left text-[13px] text-foreground transition-colors hover:bg-accent"
              type="button"
              @click="openPublicationData"
            >
              <BookOpen class="size-4 text-muted-foreground" />
              出版数据
            </button>
            <div class="my-1 h-px bg-border/70" />
            <button
              class="flex w-full cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-left text-[13px] text-foreground transition-colors hover:bg-accent"
              type="button"
              @click="activeMenu = null; emit('export-json')"
            >
              <Download class="size-4 text-muted-foreground" />
              导出 JSON
            </button>
            <button
              class="flex w-full cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-left text-[13px] text-foreground transition-colors hover:bg-accent"
              type="button"
              @click="activeMenu = null; emit('export-gedcom')"
            >
              <FileDown class="size-4 text-muted-foreground" />
              导出 GEDCOM
            </button>
          </div>
        </div>
      </div>

      <slot name="actions" />

      <BaseButton v-if="isOwner" size="sm" variant="ghost" @click="openCollaboratorDialog">
        <Users class="size-3.5" />
        协作者
      </BaseButton>

      <span class="mx-1 hidden h-4 w-px bg-border sm:inline-block" aria-hidden="true" />
      <DarkModeToggle />

      <div class="relative">
        <button
          type="button"
          :class="cn(
            'user-profile-pill flex h-8 cursor-pointer items-center gap-2 rounded-md border border-transparent bg-transparent px-1.5 text-sm text-foreground transition-colors outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/30',
            userDropdownOpen && 'is-open border-border bg-accent/60',
          )"
          @click="toggleUserDropdown"
        >
          <UserAvatar :name="currentUsername || '成员'" :seed="currentUsername" size="xs" />
          <span class="hidden max-w-[96px] truncate text-xs font-medium sm:inline">{{ currentUsername || '成员' }}</span>
          <ChevronDown
            :class="cn('size-3.5 text-muted-foreground transition-transform duration-150', userDropdownOpen && 'rotate-180')"
          />
        </button>

        <Transition name="glass-pop">
          <div
            v-if="userDropdownOpen"
            class="user-popover absolute top-[calc(100%+6px)] right-0 z-[2100] w-48 origin-top-right rounded-xl border border-border bg-popover p-1 text-popover-foreground shadow-lg"
          >
            <div class="border-b border-border px-2.5 py-2">
              <span class="block text-[11px] text-muted-foreground">当前账号</span>
              <div class="mt-0.5 truncate text-sm font-medium text-foreground">{{ currentUsername || '成员' }}</div>
            </div>
            <div class="mt-1 flex flex-col gap-0.5">
              <button
                type="button"
                class="flex w-full cursor-pointer items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-sm text-foreground transition-colors hover:bg-accent"
                @click="openAccountSettings"
              >
                <Settings class="size-4 text-muted-foreground" />
                账户设置
              </button>
              <button
                type="button"
                class="flex w-full cursor-pointer items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-sm text-foreground transition-colors hover:bg-accent"
                @click="closeTransientUi(); emit('go-back')"
              >
                <ArrowLeft class="size-4 text-muted-foreground" />
                返回族谱列表
              </button>
            </div>
          </div>
        </Transition>
      </div>
    </div>

    <!-- 账户设置弹窗 -->
    <AccountSettingsDialog v-model:visible="showSettingsDialog" />

    <!-- 导出对话框 -->
    <ExportDialog
      v-model="showExportDialog"
      :isProcessing="exporting"
      :personCount="personCount"
      :layoutWidth="layoutWidth"
      :layoutHeight="layoutHeight"
      @export-png="(payload) => { emit('download-png', payload); showExportDialog = false }"
      @export-svg="(payload) => { emit('download-svg', payload?.theme); showExportDialog = false }"
      @export-share-html="handleExportShareHtml"
      @export-pdf="handleExportPdf"
    />

    <!-- 协作者管理对话框 -->
    <BaseDialog v-model:visible="showCollabDialog" title="协作者管理" maxWidth="600px">
      <template #header>
        <div class="flex items-center gap-3">
          <div class="flex size-9 items-center justify-center rounded-xl border border-primary/25 bg-primary/10 font-serif text-base font-medium text-primary" aria-hidden="true">
            修
          </div>
          <div>
            <h2 class="m-0 font-serif text-lg font-medium text-foreground">协作者管理</h2>
            <p class="m-0 text-xs text-muted-foreground">管理谁可以查看或编辑您的族谱</p>
          </div>
        </div>
      </template>
      <CollaboratorManager :publicationId="Number(route.params.id)" />
    </BaseDialog>

    <!-- GEDCOM 导入对话框 -->
    <GedcomImportDialog
      v-model:visible="showGedcomImport"
      :currentPubId="context?.serverPublicationId?.value ?? null"
      @imported="handleGedcomImported"
    />
  </header>
</template>

<style scoped>
.glass-pop-enter-active,
.glass-pop-leave-active {
  transition: opacity var(--duration-fast) var(--ease-breath), transform var(--duration-fast) var(--ease-breath);
}

.glass-pop-enter-from,
.glass-pop-leave-to {
  opacity: 0;
  transform: translateY(-4px) scale(0.97);
}
</style>
