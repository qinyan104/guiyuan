<script setup lang="ts">
import { ref, computed, watch, onMounted, onUnmounted, nextTick } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { BookOpen, CornerDownLeft, FileText, Palette, PlusSquare, Search } from 'lucide-vue-next'
import { listPublications, type PublicationSummary } from '../api/publication'
import { isDesktopMode } from '../api/desktopMode'
import { getToken } from '../api/auth'
import { onSessionCleared } from '../api/tokenStore'
import { useUiStore, THEME_PRESETS, type ThemeMode } from '../stores/ui'
import BaseButton from './BaseButton.vue'

const router = useRouter()
const route = useRoute()

type UiStoreLike = {
  currentTheme?: string
  setTheme?: (themeId: ThemeMode) => void
}

let uiStore: UiStoreLike | null = null
try {
  uiStore = useUiStore()
} catch {
  uiStore = { currentTheme: 'slate', setTheme: () => {} }
}

const sessionActive = ref(!!getToken())

function refreshSessionState() {
  sessionActive.value = !!getToken()
}
const isPublicPage = computed(() => !!route.meta.public)
const isFunctional = computed(() => sessionActive.value && !isPublicPage.value)

const isOpen = ref(false)
const searchQuery = ref('')
const selectedIndex = ref(0)
const inputRef = ref<HTMLInputElement | null>(null)

const publications = ref<PublicationSummary[]>([])
const publicationsLoading = ref(false)
const publicationsError = ref<string | null>(null)
let fetchToken = 0

async function loadPublications() {
  if (!sessionActive.value) {
    publications.value = []
    publicationsError.value = null
    publicationsLoading.value = false
    return
  }
  const token = ++fetchToken
  publicationsLoading.value = true
  publicationsError.value = null
  try {
    const list = await listPublications()
    if (token !== fetchToken) return
    publications.value = list
  } catch {
    if (token !== fetchToken) return
    publications.value = []
    publicationsError.value = '族谱加载失败，请稍后重试'
  } finally {
    if (token === fetchToken) {
      publicationsLoading.value = false
    }
  }
}

interface CommandItem {
  id: string
  title: string
  subtitle?: string
  category: 'action' | 'publication' | 'theme' | 'tool'
  icon: string
  action: () => void
}

const currentPublicationId = computed<number | null>(() => {
  if (route.name === 'workbench') {
    const id = Number(route.params.id)
    return Number.isFinite(id) && id > 0 ? id : null
  }
  if (route.name === 'book-editor-publication') {
    const id = Number(route.params.publicationId)
    return Number.isFinite(id) && id > 0 ? id : null
  }
  return null
})

const staticCommands = computed<CommandItem[]>(() => {
  const commands: CommandItem[] = []

  if (sessionActive.value) {
    commands.push({
      id: 'cmd-new-pub',
      title: '新建宗谱存档',
      subtitle: '创建一部新的家族世系档案',
      category: 'action',
      icon: 'plus-square',
      action: () => {
        router.push({ name: 'publications' })
        isOpen.value = false
      },
    })

    if (currentPublicationId.value !== null) {
      commands.push({
        id: 'cmd-book-editor',
        title: '族谱出版数据',
        subtitle: '提取族谱元数据并下载 Markdown 文件',
        category: 'tool',
        icon: 'book-open',
        action: () => {
          router.push({
            name: 'book-editor-publication',
            params: { publicationId: currentPublicationId.value },
          })
          isOpen.value = false
        },
      })
    } else {
      commands.push({
        id: 'cmd-book-editor-pick',
        title: '族谱出版数据',
        subtitle: '先选择一部族谱，再提取元数据',
        category: 'tool',
        icon: 'book-open',
        action: () => {
          searchQuery.value = ''
          nextTick(() => inputRef.value?.focus())
        },
      })
    }

    commands.push({
      id: 'cmd-settings',
      title: isDesktopMode() ? '本地数据备份与还原' : '系统与账号设置',
      subtitle: isDesktopMode() ? '导出或还原本地离线数据库 SQL 备份' : '调整系统偏好、修改密码与权限',
      category: 'action',
      icon: 'settings',
      action: () => {
        router.push({ name: 'settings' })
        isOpen.value = false
      },
    })
  }

  for (const { id: themeId, name } of THEME_PRESETS) {
    commands.push({
      id: `theme-${themeId}`,
      title: `切换为：${name}`,
      subtitle: uiStore?.currentTheme === themeId ? '当前正在使用' : '切换界面配色',
      category: 'theme',
      icon: 'palette',
      action: () => {
        uiStore?.setTheme?.(themeId)
        isOpen.value = false
      },
    })
  }

  return commands
})

const publicationCommands = computed<CommandItem[]>(() =>
  publications.value.map(pub => ({
    id: `pub-${pub.id}`,
    title: pub.title || '未命名宗谱',
    subtitle: [pub.subtitle, pub.info?.hallName, pub.info?.ancestralOrigin].filter(Boolean).join(' · ') || '宗谱归档',
    category: 'publication' as const,
    icon: 'file-text',
    action: () => {
      router.push({ name: 'workbench', params: { id: pub.id } })
      isOpen.value = false
    },
  })),
)

const allCommands = computed<CommandItem[]>(() => [...staticCommands.value, ...publicationCommands.value])

const filteredCommands = computed(() => {
  const query = searchQuery.value.trim().toLowerCase()
  if (!query) return allCommands.value
  return allCommands.value.filter(
    cmd => cmd.title.toLowerCase().includes(query) || (cmd.subtitle && cmd.subtitle.toLowerCase().includes(query)),
  )
})

const showLoadingState = computed(() => isFunctional.value && publicationsLoading.value)
const showErrorState = computed(() => isFunctional.value && !publicationsLoading.value && !!publicationsError.value)
const showEmptyState = computed(
  () => isFunctional.value && !publicationsLoading.value && !publicationsError.value && publications.value.length === 0,
)
const showNoMatchState = computed(
  () =>
    filteredCommands.value.length === 0 && !showLoadingState.value && !showErrorState.value && !showEmptyState.value,
)

watch(filteredCommands, () => {
  selectedIndex.value = 0
})

watch(
  () => route.fullPath,
  () => {
    refreshSessionState()
    if (!sessionActive.value) {
      fetchToken += 1
      publications.value = []
      publicationsError.value = null
      publicationsLoading.value = false
    }
  },
)

function handleKeyDown(e: KeyboardEvent) {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault()
    isOpen.value = !isOpen.value
    if (isOpen.value) {
      searchQuery.value = ''
      refreshSessionState()
      if (isFunctional.value) {
        void loadPublications()
      }
      nextTick(() => inputRef.value?.focus())
    }
  } else if (e.key === 'Escape' && isOpen.value) {
    isOpen.value = false
  } else if (isOpen.value) {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (filteredCommands.value.length > 0) {
        selectedIndex.value = (selectedIndex.value + 1) % filteredCommands.value.length
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      if (filteredCommands.value.length > 0) {
        selectedIndex.value = (selectedIndex.value - 1 + filteredCommands.value.length) % filteredCommands.value.length
      }
    } else if (e.key === 'Enter') {
      e.preventDefault()
      const target = filteredCommands.value[selectedIndex.value]
      if (target) {
        target.action()
      }
    }
  }
}

let stopSessionClearedWatch: (() => void) | null = null

onMounted(() => {
  window.addEventListener('keydown', handleKeyDown)
  stopSessionClearedWatch = onSessionCleared(() => {
    sessionActive.value = false
    fetchToken += 1
    publications.value = []
    publicationsError.value = null
    publicationsLoading.value = false
    if (isOpen.value) {
      isOpen.value = false
    }
  })
})

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeyDown)
  stopSessionClearedWatch?.()
})
</script>

<template>
  <Teleport to="body">
    <transition name="palette-fade">
      <div
        v-if="isOpen"
        class="command-modal-overlay fixed inset-0 z-[1200] flex items-start justify-center bg-black/40 px-4 pt-[12vh] backdrop-blur-[2px]"
        role="dialog"
        aria-modal="true"
        aria-label="全局指令面板"
        @click.self="isOpen = false"
        @keydown.escape="isOpen = false"
      >
        <div class="flex w-full max-w-[580px] flex-col overflow-hidden rounded-xl border border-border bg-popover text-popover-foreground shadow-lg">
          <!-- Search Header -->
          <div class="flex items-center gap-3 border-b border-border px-4 py-3">
            <Search class="size-4 shrink-0 text-muted-foreground" />
            <input
              ref="inputRef"
              v-model="searchQuery"
              data-plain
              type="text"
              class="command-input flex-1 border-0 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
              :placeholder="isFunctional ? '输入指令、搜索宗谱、切换主题...' : '输入指令、切换主题...'"
            />
            <button
              type="button"
              class="cursor-pointer rounded-md border border-border bg-muted px-2 py-0.5 font-mono text-[11px] font-medium text-muted-foreground transition-colors hover:text-foreground"
              @click="isOpen = false"
            >
              ESC
            </button>
          </div>

          <!-- Results List -->
          <div class="max-h-[360px] overflow-y-auto p-1.5">
            <div v-if="showLoadingState" class="py-6 text-center text-sm text-muted-foreground">
              正在加载族谱...
            </div>
            <div
              v-else-if="showErrorState"
              class="flex items-center justify-center gap-3 py-6 text-sm text-destructive"
            >
              <span>{{ publicationsError }}</span>
              <BaseButton size="sm" variant="secondary" @click="loadPublications">重试</BaseButton>
            </div>
            <div v-else-if="showEmptyState" class="py-6 text-center text-sm text-muted-foreground">
              暂无族谱，先创建一部吧
            </div>
            <div v-else-if="showNoMatchState" class="py-8 text-center text-sm text-muted-foreground">
              未找到与「{{ searchQuery }}」匹配的指令或族谱
            </div>

            <div
              v-for="(item, index) in filteredCommands"
              :key="item.id"
              class="command-item flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 transition-colors"
              :class="index === selectedIndex ? 'selected bg-accent text-foreground' : 'text-foreground hover:bg-accent/60'"
              @mouseenter="selectedIndex = index"
              @click="item.action()"
            >
              <div
                class="flex size-8 shrink-0 items-center justify-center rounded-md transition-colors"
                :class="
                  index === selectedIndex
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-muted text-muted-foreground'
                "
              >
                <PlusSquare v-if="item.category === 'action'" class="size-4" />
                <FileText v-else-if="item.category === 'publication'" class="size-4" />
                <Palette v-else-if="item.category === 'theme'" class="size-4" />
                <BookOpen v-else class="size-4" />
              </div>

              <div class="min-w-0 flex-1">
                <div class="truncate text-sm font-medium text-foreground">{{ item.title }}</div>
                <div v-if="item.subtitle" class="truncate text-xs text-muted-foreground">
                  {{ item.subtitle }}
                </div>
              </div>

              <div
                v-if="index === selectedIndex"
                class="flex shrink-0 items-center gap-1 text-xs font-medium text-muted-foreground"
              >
                <span>跳转</span>
                <CornerDownLeft class="size-3.5" />
              </div>
            </div>
          </div>

          <!-- Command Footer Cues -->
          <div class="flex flex-wrap items-center gap-4 border-t border-border bg-muted/40 px-5 py-2.5 text-[11px] text-muted-foreground">
            <span class="inline-flex items-center gap-1">
              <kbd class="rounded border border-border bg-background px-1.5 py-0.5 font-mono text-[10px] text-foreground">↑ ↓</kbd>
              遍历选项
            </span>
            <span class="inline-flex items-center gap-1">
              <kbd class="rounded border border-border bg-background px-1.5 py-0.5 font-mono text-[10px] text-foreground">Enter</kbd>
              确认跳转
            </span>
            <span class="inline-flex items-center gap-1">
              <kbd class="rounded border border-border bg-background px-1.5 py-0.5 font-mono text-[10px] text-foreground">Ctrl + K</kbd>
              随时呼出/隐藏
            </span>
          </div>
        </div>
      </div>
    </transition>
  </Teleport>
</template>

<style scoped>
.palette-fade-enter-active,
.palette-fade-leave-active {
  transition: opacity var(--duration-fast) ease;
}

.palette-fade-enter-from,
.palette-fade-leave-to {
  opacity: 0;
}
</style>
