<script setup lang="ts">
import { ref, computed, watch, onMounted, onUnmounted, nextTick } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { listPublications, type PublicationSummary } from '../api/publication'
import { getToken } from '../api/auth'
import { onSessionCleared } from '../api/tokenStore'
import { useUiStore, THEME_PRESETS, type ThemeMode } from '../stores/ui'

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

// App.vue 将本面板全局挂载（含 /login、/ 等公开页）。面板只在「已登录且处于
// 受保护页面」时提供真实指令，避免公开页面上出现点不动的受保护命令。
// getToken() 本身不是响应式来源，因此用 ref 承载会话状态，并在打开面板、路由
// 变化与注销事件时重新读取。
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
      subtitle: '开宗立派，创建全新的家族基因档案库',
      category: 'action',
      icon: 'plus-square',
      action: () => {
        router.push({ name: 'publications' })
        isOpen.value = false
      },
    })

    // 「出版数据」依赖当前族谱上下文；没有上下文时引导用户先选择族谱，
    // 绝不臆造默认 ID。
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
      title: '系统与账号设置',
      subtitle: '调整系统偏好、修改密码与权限',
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
    <transition name="sheet-slide">
      <div
        v-if="isOpen"
        class="command-modal-overlay"
        role="dialog"
        aria-modal="true"
        aria-label="全局指令面板"
        @click.self="isOpen = false"
        @keydown.escape="isOpen = false"
      >
        <div class="command-palette-card">
          <!-- Search Header -->
          <div class="command-search-header">
            <svg class="search-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" /></svg>
            <input
              ref="inputRef"
              v-model="searchQuery"
              type="text"
              class="command-input"
              :placeholder="isFunctional ? '输入指令、搜索宗谱、切换主题...' : '输入指令、切换主题...'"
            />
            <span class="esc-badge" @click="isOpen = false">ESC</span>
          </div>

          <!-- Results List -->
          <div class="command-results-list">
            <div v-if="showLoadingState" class="command-status">正在加载族谱...</div>
            <div v-else-if="showErrorState" class="command-status command-status--error">
              <span>{{ publicationsError }}</span>
              <button type="button" class="command-retry" @click="loadPublications">重试</button>
            </div>
            <div v-else-if="showEmptyState" class="command-status">暂无族谱，先创建一部吧</div>
            <div v-else-if="showNoMatchState" class="command-empty">
              未找到与「{{ searchQuery }}」匹配的指令或宗谱
            </div>

            <div
              v-for="(item, index) in filteredCommands"
              :key="item.id"
              class="command-item"
              :class="{ selected: index === selectedIndex }"
              @mouseenter="selectedIndex = index"
              @click="item.action()"
            >
              <div class="item-icon">
                <svg v-if="item.category === 'action'" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="3" width="18" height="18" rx="2" ry="2" /><line x1="12" y1="8" x2="12" y2="16" /><line x1="8" y1="12" x2="16" y2="12" /></svg>
                <svg v-else-if="item.category === 'publication'" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /></svg>
                <svg v-else-if="item.category === 'theme'" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12.5" cy="8.5" r="1.5" /><circle cx="8.5" cy="12.5" r="1.5" /><circle cx="15.5" cy="12.5" r="1.5" /><circle cx="12.5" cy="16.5" r="1.5" /><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.92 0 1.5-.67 1.5-1.5 0-.39-.15-.74-.39-1.01-.23-.26-.38-.61-.38-.99 0-.83.67-1.5 1.5-1.5H16c3.31 0 6-2.69 6-6 0-4.96-4.49-9-10-9z" /></svg>
                <svg v-else width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" /><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" /></svg>
              </div>

              <div class="item-text">
                <div class="item-title">{{ item.title }}</div>
                <div v-if="item.subtitle" class="item-subtitle">{{ item.subtitle }}</div>
              </div>

              <div v-if="index === selectedIndex" class="item-enter-hint">
                <span>跳转</span> ↵
              </div>
            </div>
          </div>

          <!-- Command Footer Cues -->
          <div class="command-footer">
            <span class="key-hint"><b>↑ ↓</b> 遍历选项</span>
            <span class="key-hint"><b>↵ Enter</b> 确认跳转</span>
            <span class="key-hint"><b>Ctrl + K</b> 随时呼出/隐藏</span>
          </div>
        </div>
      </div>
    </transition>
  </Teleport>
</template>

<style scoped>
.command-modal-overlay {
  position: fixed;
  inset: 0;
  background: var(--overlay-scrim);
  backdrop-filter: blur(var(--overlay-blur));
  -webkit-backdrop-filter: blur(var(--overlay-blur));
  display: flex;
  align-items: flex-start;
  justify-content: center;
  z-index: var(--z-critical);
  padding-top: 12vh;
}

.command-palette-card {
  width: 100%;
  max-width: 620px;
  background: var(--color-panel-bg);
  border: 1px solid var(--color-card-stroke);
  border-radius: var(--radius-2xl);
  box-shadow: 0 24px 48px -12px rgba(0, 0, 0, 0.22), var(--shadow-whisper);
  overflow: hidden;
  display: flex;
  flex-direction: column;
  animation: popIn var(--duration-normal) cubic-bezier(0.16, 1, 0.3, 1);
}

@keyframes popIn {
  from { opacity: 0; transform: scale(0.97) translateY(-10px); }
  to { opacity: 1; transform: scale(1) translateY(0); }
}

.command-search-header {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 20px 24px;
  border-bottom: 1px solid var(--color-card-stroke);
}

.search-icon {
  color: var(--color-neutral-6);
  flex-shrink: 0;
}

.command-input {
  flex: 1;
  border: none;
  background: transparent;
  font-family: inherit;
  font-size: var(--text-copy-16);
  color: var(--color-neutral-10);
  outline: none;
}

.command-input::placeholder {
  color: var(--color-neutral-5);
}

.esc-badge {
  font-size: 11px;
  font-family: var(--font-mono);
  font-weight: 600;
  padding: 4px 8px;
  border-radius: var(--radius-md);
  background: var(--color-neutral-3);
  color: var(--color-neutral-7);
  border: 1px solid var(--color-card-stroke);
  cursor: pointer;
}

.command-results-list {
  max-height: 360px;
  overflow-y: auto;
  padding: 8px;
}

.command-status {
  padding: 24px 20px;
  text-align: center;
  font-size: var(--text-copy-14);
  color: var(--color-neutral-6);
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
}

.command-status--error {
  color: var(--color-error, #b91c1c);
}

.command-retry {
  border: 1px solid var(--color-card-stroke);
  background: var(--color-neutral-2);
  color: var(--color-neutral-8);
  font-size: var(--text-label-12);
  font-weight: 600;
  padding: 4px 12px;
  border-radius: var(--radius-md);
  cursor: pointer;
  transition: all var(--duration-fast) ease;
}

.command-retry:hover {
  background: var(--color-accent-muted);
  color: var(--color-accent);
}

.command-empty {
  padding: 32px 20px;
  text-align: center;
  font-size: var(--text-copy-14);
  color: var(--color-neutral-6);
}

.command-item {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 12px 14px;
  border-radius: var(--radius-lg);
  cursor: pointer;
  transition: all var(--duration-fast) ease;
}

.command-item.selected {
  background: var(--color-accent-muted);
  color: var(--color-accent);
}

.item-icon {
  width: 32px;
  height: 32px;
  border-radius: var(--radius-md);
  background: var(--color-neutral-3);
  color: var(--color-neutral-7);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.command-item.selected .item-icon {
  background: var(--color-accent);
  color: var(--color-text-on-accent);
}

.item-text {
  flex: 1;
  min-width: 0;
}

.item-title {
  font-size: var(--text-copy-14);
  font-weight: 600;
  color: var(--color-neutral-10);
  margin-bottom: 2px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.item-subtitle {
  font-size: var(--text-label-12);
  color: var(--color-neutral-6);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.item-enter-hint {
  font-size: var(--text-label-12);
  color: var(--color-accent);
  font-weight: 600;
  display: flex;
  align-items: center;
  gap: 4px;
}

.command-footer {
  padding: 10px 20px;
  border-top: 1px solid var(--color-card-stroke);
  background: var(--color-neutral-1);
  display: flex;
  align-items: center;
  gap: 16px;
}

.key-hint {
  font-size: 11px;
  color: var(--color-neutral-6);
}

.key-hint b {
  font-family: var(--font-mono);
  font-weight: 600;
  background: var(--color-neutral-3);
  padding: 1px 4px;
  border-radius: var(--radius-sm);
  color: var(--color-neutral-8);
}
</style>
