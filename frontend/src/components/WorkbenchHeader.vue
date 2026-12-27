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
import { isDesktopMode } from '../api/desktopMode'
import ExportDialog from '../features/export/ExportDialog.vue'
import type { ThemeMode } from '../features/export/exportTheme'
import type { PngExportQuality } from '../features/export/publicationExport'
import GedcomImportDialog from '../features/gedcom/GedcomImportDialog.vue'
import { SYNC_STATUS_LABELS, type SyncStatus } from '../lib/syncStatusCopy'
import { usePublicationShell } from '../composables/usePublicationShell'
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
const pubShell = usePublicationShell()
const inPublicationShell = computed(() => Boolean(pubShell))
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
  if (isDesktopMode()) return '本地离线存档'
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
  if (!target) return
  if (headerRoot.value?.contains(target)) return
  if (pubShell?.actionsTarget.value?.contains(target)) return
  closeTransientUi()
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
  <template v-if="inPublicationShell">
    <input
      ref="fileInputRef"
      type="file"
      accept=".json"
      class="hidden"
      @change="emit('import-json', $event)"
    />

    <Teleport v-if="pubShell?.statusTarget.value" :to="pubShell.statusTarget.value">
      <span
        class="ml-1 inline-flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground"
        :title="`${roleDetail} · ${draftDescriptor}`"
      >
        <span :class="cn('sync-dot size-1.5 rounded-full', `sync-dot--${syncStatus}`, syncDotClass)" :title="syncStatusLabel" />
        <span class="topbar__status-text hidden sm:inline">{{ syncStatusLabel }}</span>
      </span>
    </Teleport>

    <Teleport v-if="pubShell?.actionsTarget.value" :to="pubShell.actionsTarget.value">
      <div class="flex items-center gap-1" role="group" aria-label="画布操作">
        <div v-if="!isReadOnly" class="relative">
          <BaseButton
            size="sm"
            variant="ghost"
            class="dropdown-trigger h-8 px-2.5 text-xs text-foreground/80 hover:text-foreground"
            aria-haspopup="menu"
            :aria-expanded="activeMenu === 'research'"
            @click="toggleMenu('research')"
          >
            <Upload :stroke-width="1.5" class="size-3.5" />
            <span>导入</span>
            <ChevronDown class="size-3 opacity-60" />
          </BaseButton>
          <div
            v-if="activeMenu === 'research'"
            class="dropdown-menu tone-popover-surface absolute top-[calc(100%+6px)] right-0 z-[var(--tone-z-popover)] min-w-[168px] p-1 text-popover-foreground"
            role="menu"
          >
            <button
              class="flex w-full cursor-pointer items-center gap-2 rounded-tone-sm px-2.5 py-2 text-left text-xs text-foreground transition-colors hover:bg-accent"
              type="button"
              @click="handleImportClick"
            >
              <Upload class="size-3.5 text-muted-foreground" />
              导入 JSON
            </button>
            <div v-if="!isDesktopMode()" class="my-1 h-px bg-border/60" />
            <button
              v-if="!isDesktopMode()"
              class="flex w-full cursor-pointer items-center gap-2 rounded-tone-sm px-2.5 py-2 text-left text-xs text-foreground transition-colors hover:bg-accent"
              type="button"
              @click="activeMenu = null; showGedcomImport = true"
            >
              <FileUp class="size-3.5 text-muted-foreground" />
              导入 GEDCOM
            </button>
          </div>
        </div>

        <BaseButton
          v-if="isOwner && !isDesktopMode()"
          size="sm"
          variant="ghost"
          class="h-8 px-2.5 text-xs text-foreground/80 hover:text-foreground"
          @click="openCollaboratorDialog"
        >
          <Users :stroke-width="1.5" class="size-3.5" />
          <span class="hidden sm:inline">协作者</span>
        </BaseButton>

        <slot name="actions" />

        <div class="relative">
          <BaseButton
            size="sm"
            variant="secondary"
            class="dropdown-trigger h-8 px-2.5 text-xs"
            aria-haspopup="menu"
            :aria-expanded="activeMenu === 'export'"
            @click="toggleMenu('export')"
          >
            <Download :stroke-width="1.5" class="size-3.5" />
            <span>导出</span>
            <ChevronDown class="size-3 opacity-60" />
          </BaseButton>
          <div
            v-if="activeMenu === 'export'"
            class="dropdown-menu tone-popover-surface absolute top-[calc(100%+6px)] right-0 z-[var(--tone-z-popover)] min-w-[184px] p-1 text-popover-foreground"
            role="menu"
          >
            <button
              class="flex w-full cursor-pointer items-center gap-2 rounded-tone-sm px-2.5 py-2 text-left text-xs text-foreground transition-colors hover:bg-accent"
              type="button"
              @click="openExportDialog"
            >
              <FileText class="size-3.5 text-muted-foreground" />
              导出图片与 HTML
            </button>
            <div class="my-1 h-px bg-border/60" />
            <button
              class="flex w-full cursor-pointer items-center gap-2 rounded-tone-sm px-2.5 py-2 text-left text-xs text-foreground transition-colors hover:bg-accent"
              type="button"
              @click="activeMenu = null; emit('export-json')"
            >
              <Download class="size-3.5 text-muted-foreground" />
              导出 JSON
            </button>
            <button
              v-if="!isDesktopMode()"
              class="flex w-full cursor-pointer items-center gap-2 rounded-tone-sm px-2.5 py-2 text-left text-xs text-foreground transition-colors hover:bg-accent"
              type="button"
              @click="activeMenu = null; emit('export-gedcom')"
            >
              <FileDown class="size-3.5 text-muted-foreground" />
              导出 GEDCOM
            </button>
          </div>
        </div>

        <span class="ml-1 hidden h-3.5 w-px bg-border/70 sm:inline-block" aria-hidden="true" />
      </div>
    </Teleport>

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
        <div class="flex flex-col gap-0.5">
          <h2 class="m-0 text-base font-semibold tracking-tight text-foreground">协作者管理</h2>
          <p class="m-0 text-xs text-muted-foreground">管理谁可以查看或编辑您的族谱</p>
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
  </template>

  <header
    v-else
    ref="headerRoot"
    class="topbar relative z-30 flex h-12 shrink-0 items-center justify-between gap-3 border-b border-border/60 bg-card px-3 text-foreground sm:px-4"
  >
    <input
      ref="fileInputRef"
      type="file"
      accept=".json"
      class="hidden"
      @change="emit('import-json', $event)"
    />

    <!-- 左侧：极简返回 + 面包屑标题 + 轻状态点 -->
    <div class="flex min-w-0 flex-1 items-center gap-2">
      <button
        type="button"
        class="topbar-title inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md border border-transparent bg-transparent text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
        title="返回族谱列表"
        aria-label="返回族谱列表"
        @click="emit('go-back')"
      >
        <ArrowLeft class="size-4" />
      </button>

      <div class="flex min-w-0 items-center gap-1.5 text-[13px]">
        <button
          type="button"
          class="hidden shrink-0 cursor-pointer border-0 bg-transparent p-0 text-muted-foreground transition-colors hover:text-foreground sm:inline"
          @click="emit('go-back')"
        >
          归源
        </button>
        <span class="hidden text-muted-foreground/45 sm:inline" aria-hidden="true">/</span>
        <span
          class="truncate font-medium text-foreground"
          :title="`${publicationTitle} · ${roleDetail} · ${draftDescriptor}`"
        >
          {{ publicationTitle }}
        </span>
      </div>

      <span
        class="ml-1 inline-flex shrink-0 items-center gap-1.5 text-[11px] text-muted-foreground"
        :title="`${roleDetail} · ${draftDescriptor}`"
      >
        <span :class="cn('sync-dot size-1.5 rounded-full', `sync-dot--${syncStatus}`, syncDotClass)" :title="syncStatusLabel" />
        <span class="topbar__status-text hidden sm:inline">{{ syncStatusLabel }}</span>
      </span>
    </div>

    <!-- 右侧：精简主次分明的操作区 -->
    <div class="flex shrink-0 items-center justify-end gap-1" aria-label="工作台操作">
      <div class="flex items-center gap-0.5" role="group" aria-label="谱系工具">
        <div class="relative">
          <BaseButton
            size="sm"
            variant="ghost"
            class="dropdown-trigger h-8 px-2.5 text-xs text-foreground/80 hover:text-foreground"
            aria-haspopup="menu"
            :aria-expanded="activeMenu === 'views'"
            @click="toggleMenu('views')"
          >
            视图
            <ChevronDown class="size-3 opacity-60" />
          </BaseButton>
          <div
            v-if="activeMenu === 'views'"
            class="dropdown-menu absolute top-[calc(100%+6px)] right-0 z-[2100] min-w-[156px] rounded-xl border border-border/80 bg-popover p-1 text-popover-foreground shadow-lg"
            role="menu"
          >
            <button
              class="flex w-full cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs text-foreground transition-colors hover:bg-accent"
              type="button"
              @click="activeMenu = null; emit('view-timeline')"
            >
              <Clock class="size-3.5 text-muted-foreground" />
              大事年表
            </button>
            <button
              class="flex w-full cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs text-foreground transition-colors hover:bg-accent"
              type="button"
              @click="activeMenu = null; emit('view-stats')"
            >
              <BarChart3 class="size-3.5 text-muted-foreground" />
              族谱统计
            </button>
            <div v-if="!isDesktopMode()" class="my-1 h-px bg-border/60" />
            <button
              v-if="!isDesktopMode()"
              class="flex w-full cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs text-foreground transition-colors hover:bg-accent"
              type="button"
              @click="activeMenu = null; emit('view-activity')"
            >
              <History class="size-3.5 text-muted-foreground" />
              协作动态
            </button>
          </div>
        </div>

        <div v-if="!isReadOnly" class="relative">
          <BaseButton
            size="sm"
            variant="ghost"
            class="dropdown-trigger h-8 px-2.5 text-xs text-foreground/80 hover:text-foreground"
            aria-haspopup="menu"
            :aria-expanded="activeMenu === 'research'"
            @click="toggleMenu('research')"
          >
            导入
            <ChevronDown class="size-3 opacity-60" />
          </BaseButton>
          <div
            v-if="activeMenu === 'research'"
            class="dropdown-menu absolute top-[calc(100%+6px)] right-0 z-[2100] min-w-[168px] rounded-xl border border-border/80 bg-popover p-1 text-popover-foreground shadow-lg"
            role="menu"
          >
            <button
              class="flex w-full cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs text-foreground transition-colors hover:bg-accent"
              type="button"
              @click="handleImportClick"
            >
              <Upload class="size-3.5 text-muted-foreground" />
              导入 JSON
            </button>
            <div v-if="!isDesktopMode()" class="my-1 h-px bg-border/60" />
            <button
              v-if="!isDesktopMode()"
              class="flex w-full cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs text-foreground transition-colors hover:bg-accent"
              type="button"
              @click="activeMenu = null; showGedcomImport = true"
            >
              <FileUp class="size-3.5 text-muted-foreground" />
              导入 GEDCOM
            </button>
          </div>
        </div>

        <BaseButton
          v-if="isOwner && !isDesktopMode()"
          size="sm"
          variant="ghost"
          class="h-8 px-2.5 text-xs text-foreground/80 hover:text-foreground"
          @click="openCollaboratorDialog"
        >
          <Users class="size-3.5" />
          <span class="hidden sm:inline">协作者</span>
        </BaseButton>

        <slot name="actions" />

        <div class="relative">
          <BaseButton
            size="sm"
            variant="primary"
            class="dropdown-trigger h-8 px-3 text-xs"
            aria-haspopup="menu"
            :aria-expanded="activeMenu === 'export'"
            @click="toggleMenu('export')"
          >
            导出
            <ChevronDown class="size-3 opacity-75" />
          </BaseButton>
          <div
            v-if="activeMenu === 'export'"
            class="dropdown-menu absolute top-[calc(100%+6px)] right-0 z-[2100] min-w-[184px] rounded-xl border border-border/80 bg-popover p-1 text-popover-foreground shadow-lg"
            role="menu"
          >
            <button
              class="flex w-full cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs text-foreground transition-colors hover:bg-accent"
              type="button"
              @click="openExportDialog"
            >
              <FileText class="size-3.5 text-muted-foreground" />
              导出图片与 HTML
            </button>
            <button
              class="flex w-full cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs text-foreground transition-colors hover:bg-accent"
              type="button"
              @click="openPublicationData"
            >
              <BookOpen class="size-3.5 text-muted-foreground" />
              出版数据
            </button>
            <div class="my-1 h-px bg-border/60" />
            <button
              class="flex w-full cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs text-foreground transition-colors hover:bg-accent"
              type="button"
              @click="activeMenu = null; emit('export-json')"
            >
              <Download class="size-3.5 text-muted-foreground" />
              导出 JSON
            </button>
            <button
              v-if="!isDesktopMode()"
              class="flex w-full cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs text-foreground transition-colors hover:bg-accent"
              type="button"
              @click="activeMenu = null; emit('export-gedcom')"
            >
              <FileDown class="size-3.5 text-muted-foreground" />
              导出 GEDCOM
            </button>
          </div>
        </div>
      </div>

      <span class="mx-1 hidden h-4 w-px bg-border/70 sm:inline-block" aria-hidden="true" />
      <DarkModeToggle compact />

      <div class="relative">
        <button
          type="button"
          :class="cn(
            'user-profile-pill flex size-8 cursor-pointer items-center justify-center rounded-full border border-transparent bg-transparent text-sm text-foreground transition-colors outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/30',
            userDropdownOpen && 'is-open border-border bg-muted/80',
          )"
          :title="currentUsername || '成员'"
          @click="toggleUserDropdown"
        >
          <UserAvatar :name="currentUsername || '成员'" :seed="currentUsername" size="xs" />
        </button>

        <Transition name="glass-pop">
          <div
            v-if="userDropdownOpen"
            class="user-popover absolute top-[calc(100%+6px)] right-0 z-[2100] w-48 origin-top-right rounded-xl border border-border/80 bg-popover p-1 text-popover-foreground shadow-lg"
          >
            <div class="border-b border-border/60 px-2.5 py-2">
              <span class="block text-[11px] text-muted-foreground">当前账号</span>
              <div class="mt-0.5 truncate text-sm font-medium text-foreground">{{ currentUsername || '成员' }}</div>
            </div>
            <div class="mt-1 flex flex-col gap-0.5">
              <button
                type="button"
                class="flex w-full cursor-pointer items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-foreground transition-colors hover:bg-accent"
                @click="openAccountSettings"
              >
                <Settings class="size-3.5 text-muted-foreground" />
                {{ isDesktopMode() ? '数据备份与还原' : '账户设置' }}
              </button>
              <button
                type="button"
                class="flex w-full cursor-pointer items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs text-foreground transition-colors hover:bg-accent"
                @click="closeTransientUi(); emit('go-back')"
              >
                <ArrowLeft class="size-3.5 text-muted-foreground" />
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
        <div class="flex flex-col gap-0.5">
          <h2 class="m-0 text-base font-semibold tracking-tight text-foreground">协作者管理</h2>
          <p class="m-0 text-xs text-muted-foreground">管理谁可以查看或编辑您的族谱</p>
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
