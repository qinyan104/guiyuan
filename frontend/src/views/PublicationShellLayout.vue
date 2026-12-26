<script setup lang="ts">
import {
  BarChart3,
  BookOpen,
  BookOpenText,
  Check,
  ChevronsUpDown,
  ClipboardCheck,
  Clock,
  History,
  Images,
  LayoutDashboard,
  Search,
  UserCheck,
} from 'lucide-vue-next'
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import { isAdmin } from '../api/auth'
import { isDesktopMode } from '../api/desktopMode'
import BrandMark from '../components/BrandMark.vue'
import DarkModeToggle from '../components/DarkModeToggle.vue'
import { providePublicationShell } from '../composables/usePublicationShell'
import { useActivePublicationStore } from '../stores/activePublication'

interface PublicationTabItem {
  key: string
  label: string
  routeName: string
  icon: typeof LayoutDashboard
  adminOnly?: boolean
  buildParams: (pubId: number) => Record<string, number>
}

const route = useRoute()
const router = useRouter()
const activePublicationStore = useActivePublicationStore()

const actionsTargetRef = ref<HTMLElement | null>(null)
const statusTargetRef = ref<HTMLElement | null>(null)
providePublicationShell(actionsTargetRef, statusTargetRef)

const switcherOpen = ref(false)
const switcherQuery = ref('')

const routePubId = computed<number | null>(() => {
  const raw = route.params?.id ?? route.params?.publicationId ?? route.params?.pubId
  const parsed = Number(raw)
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null
})

const activeRouteName = computed(() => String(route.name ?? ''))
const isFullBleed = computed(() => Boolean(route.meta?.fullBleed))

const routerViewKey = computed(() => {
  const pubId = route.params?.id
  if (pubId !== undefined && pubId !== '') {
    return `pub-${String(pubId)}`
  }
  return route.fullPath
})

const activePublication = computed(() => {
  if (routePubId.value !== null) {
    const matched = activePublicationStore.publications.find(pub => pub.id === routePubId.value)
    if (matched) return matched
  }
  return activePublicationStore.activePublication
})

const activeTitle = computed(() => activePublication.value?.title || '未命名族谱')

const filteredPublications = computed(() => {
  const keyword = switcherQuery.value.trim().toLowerCase()
  const list = activePublicationStore.publications
  if (!keyword) return list
  return list.filter(pub => {
    const title = (pub.title || '').toLowerCase()
    const subtitle = (pub.subtitle || '').toLowerCase()
    return title.includes(keyword) || subtitle.includes(keyword)
  })
})

const tabItems = computed<PublicationTabItem[]>(() => {
  const items: PublicationTabItem[] = [
    {
      key: 'canvas',
      label: '族谱画布',
      routeName: 'workbench',
      icon: LayoutDashboard,
      buildParams: id => ({ id }),
    },
    {
      key: 'gallery',
      label: '家族相册',
      routeName: 'publication-gallery',
      icon: Images,
      buildParams: id => ({ id }),
    },
    {
      key: 'timeline',
      label: '大事年表',
      routeName: 'publication-timeline',
      icon: Clock,
      buildParams: id => ({ id }),
    },
    {
      key: 'stats',
      label: '世系统计',
      routeName: 'publication-stats',
      icon: BarChart3,
      buildParams: id => ({ id }),
    },
    {
      key: 'activity',
      label: '协作动态',
      routeName: 'publication-activity',
      icon: History,
      buildParams: id => ({ id }),
    },
    {
      key: 'book',
      label: '出版导出',
      routeName: 'book-editor-publication',
      icon: BookOpenText,
      buildParams: publicationId => ({ publicationId }),
    },
    {
      key: 'reviews',
      label: '审批中心',
      routeName: 'admin-reviews',
      icon: ClipboardCheck,
      adminOnly: true,
      buildParams: pubId => ({ pubId }),
    },
    {
      key: 'accounts',
      label: '人物认领',
      routeName: 'admin-accounts',
      icon: UserCheck,
      adminOnly: true,
      buildParams: pubId => ({ pubId }),
    },
  ]
  return items.filter(item => {
    if (isDesktopMode() && (item.key === 'activity' || item.adminOnly)) return false
    return !item.adminOnly || isAdmin()
  })
})

watch(
  routePubId,
  id => {
    if (id !== null) {
      activePublicationStore.setActivePublication(id)
    }
  },
  { immediate: true },
)

watch(switcherOpen, open => {
  if (!open) {
    switcherQuery.value = ''
  }
})

onMounted(() => {
  void activePublicationStore.loadPublications()
})

function goToLobby() {
  router.push({ name: 'publications' })
}

function switchTab(item: PublicationTabItem) {
  const pubId = routePubId.value ?? activePublication.value?.id
  if (!pubId) return
  if (activeRouteName.value === item.routeName) return
  activePublicationStore.setActivePublication(pubId)
  router.push({ name: item.routeName, params: item.buildParams(pubId) })
}

function selectPublication(pubId: number) {
  activePublicationStore.setActivePublication(pubId)
  switcherOpen.value = false
  const currentTab = tabItems.value.find(item => item.routeName === activeRouteName.value)
  if (currentTab) {
    router.push({ name: currentTab.routeName, params: currentTab.buildParams(pubId) })
  } else {
    router.push({ name: 'workbench', params: { id: pubId } })
  }
}
</script>

<template>
  <div
    :class="
      cn(
        'tone-pub-shell flex w-full flex-col',
        isFullBleed ? 'h-dvh overflow-hidden' : 'min-h-dvh',
      )
    "
  >
    <!-- GitHub / Vercel 风格一体化两行顶栏（共用纯净表面，仅最底一条发丝边） -->
    <header class="tone-pub-header sticky top-0 shrink-0">
      <!-- 第一行 48px：上下文导航 + 轻盈族谱切换器 + 当前视图动作 -->
      <div class="flex h-12 items-center justify-between gap-3 px-4 lg:px-6">
        <div class="flex min-w-0 items-center gap-1.5">
          <button
            type="button"
            data-slot="lobby-link"
            class="tone-crumb-btn tone-focus inline-flex shrink-0 cursor-pointer items-center gap-2 border-0 bg-transparent px-1.5 py-1"
            title="返回全部族谱"
            @click="goToLobby"
          >
            <BrandMark size="sm" />
            <span class="tone-brand-label hidden sm:inline">归源</span>
          </button>

          <span class="tone-crumb-sep select-none" aria-hidden="true">/</span>

          <DropdownMenu v-model:open="switcherOpen">
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                data-slot="publication-switcher"
                class="tone-switcher-trigger tone-focus inline-flex max-w-[220px] min-w-0 cursor-pointer items-center gap-2 border-0 bg-transparent px-2 py-1 sm:max-w-[320px]"
                :title="activeTitle"
              >
                <span class="tone-switcher-badge inline-flex size-5 shrink-0 items-center justify-center">
                  {{ activeTitle.slice(0, 1) }}
                </span>
                <span class="tone-switcher-name truncate">{{ activeTitle }}</span>
                <ChevronsUpDown :stroke-width="1.5" class="tone-switcher-chevron size-3.5 shrink-0" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              class="tone-popover-surface min-w-64 p-1.5"
              side="bottom"
              align="start"
              :sideOffset="6"
            >
              <div v-if="activePublicationStore.publications.length > 4" class="px-1 pb-1.5">
                <div class="tone-switcher-search flex items-center gap-1.5 px-2">
                  <Search :stroke-width="1.5" class="tone-switcher-chevron size-3.5 shrink-0" />
                  <input
                    v-model="switcherQuery"
                    type="text"
                    placeholder="搜索族谱名称..."
                    class="tone-switcher-input tone-focus w-full border-0 bg-transparent py-1.5"
                    @keydown.stop
                  >
                </div>
              </div>
              <div class="max-h-64 overflow-y-auto">
                <template v-if="filteredPublications.length > 0">
                  <DropdownMenuItem
                    v-for="pub in filteredPublications"
                    :key="pub.id"
                    class="flex cursor-pointer items-center justify-between gap-2"
                    @select="selectPublication(pub.id)"
                  >
                    <span class="truncate">{{ pub.title || '未命名族谱' }}</span>
                    <Check
                      v-if="(routePubId ?? activePublication?.id) === pub.id"
                      :stroke-width="1.75"
                      class="size-3.5 shrink-0"
                    />
                  </DropdownMenuItem>
                </template>
                <div v-else class="px-2 py-3 text-center text-xs text-muted-foreground">
                  {{ activePublicationStore.publications.length === 0 ? '暂无族谱' : '未找到匹配的族谱' }}
                </div>
              </div>
              <DropdownMenuSeparator class="my-1" />
              <DropdownMenuItem class="cursor-pointer" @select="goToLobby">
                <BookOpen :stroke-width="1.5" class="mr-2 size-3.5 text-muted-foreground" />
                <span>管理全部族谱</span>
                <span
                  v-if="activePublicationStore.publications.length > 0"
                  class="ml-auto text-xs text-muted-foreground tabular-nums"
                >
                  {{ activePublicationStore.publications.length }}
                </span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <!-- 画布同步状态点插槽（Teleport 投射至此） -->
          <div ref="statusTargetRef" class="flex shrink-0 items-center empty:hidden" />
        </div>

        <div class="flex shrink-0 items-center gap-1.5">
          <!-- 当前 Tab 专属动作插槽（画布的导入/协作者/导出投射至此） -->
          <div ref="actionsTargetRef" class="flex shrink-0 items-center gap-1 empty:hidden" />
          <DarkModeToggle compact align="right" />
        </div>
      </div>

      <!-- 第二行 38px：横向 Tab 导航，与第一行左侧严格对齐 -->
      <nav
        aria-label="族谱工作区视图"
        class="tone-no-scrollbar flex h-[38px] items-center gap-1 overflow-x-auto px-4 lg:px-6"
      >
        <button
          v-for="item in tabItems"
          :key="item.key"
          type="button"
          data-slot="pub-tab"
          :data-active="activeRouteName === item.routeName"
          :aria-current="activeRouteName === item.routeName ? 'page' : undefined"
          :class="
            cn(
              'tone-pub-tab tone-focus relative inline-flex h-full shrink-0 cursor-pointer items-center gap-1.5 border-0 bg-transparent px-2.5 whitespace-nowrap',
              activeRouteName === item.routeName && 'is-active',
            )
          "
          @click="switchTab(item)"
        >
          <span class="tone-pub-tab-inner inline-flex items-center gap-1.5 px-1.5 py-1">
            <component :is="item.icon" :stroke-width="1.5" class="tone-pub-tab-icon size-3.5 shrink-0" />
            <span>{{ item.label }}</span>
          </span>
          <span v-if="activeRouteName === item.routeName" class="tone-pub-tab-indicator" aria-hidden="true" />
        </button>
      </nav>
    </header>

    <!-- 内容区：画布与出版导出铺满剩余高度，其余页面居中自然滚动 -->
    <div v-if="isFullBleed" class="flex min-h-0 flex-1 flex-col overflow-hidden">
      <router-view v-slot="{ Component }">
        <component :is="Component" v-if="Component" :key="routerViewKey" />
      </router-view>
    </div>
    <div v-else class="flex flex-1 flex-col">
      <div class="mx-auto w-full max-w-[1160px] px-4 py-6 lg:px-6">
        <router-view v-slot="{ Component }">
          <component :is="Component" v-if="Component" :key="routerViewKey" />
        </router-view>
      </div>
    </div>
  </div>
</template>

<style scoped>
.tone-pub-shell {
  background-color: var(--tone-bg-surface);
  color: var(--tone-ink);
  font-family: var(--tone-font-sans);
}

.tone-pub-header {
  z-index: var(--tone-z-header);
  background-color: var(--tone-bg-sidebar);
  border-bottom: 1px solid var(--tone-border);
}

.tone-crumb-btn {
  border-radius: var(--tone-radius-md);
  corner-shape: var(--tone-corner-shape);
  transition: background-color var(--duration-fast) ease;
}

.tone-crumb-btn:hover {
  background-color: var(--tone-bg-hover);
}

.tone-brand-label {
  font-family: var(--tone-font-display);
  font-size: var(--tone-text-caption);
  font-weight: var(--tone-weight-semibold);
  letter-spacing: var(--tone-tracking-heading);
  color: var(--tone-ink);
}

.tone-crumb-sep {
  color: var(--tone-ink-faint);
  opacity: 0.45;
  font-size: var(--tone-text-sm);
}

.tone-switcher-trigger {
  border-radius: var(--tone-radius-md);
  corner-shape: var(--tone-corner-shape);
  transition: background-color var(--duration-fast) ease;
}

.tone-switcher-trigger:hover,
.tone-switcher-trigger[data-state='open'] {
  background-color: var(--tone-bg-hover);
}

.tone-switcher-badge {
  border-radius: var(--tone-radius-sm);
  background-color: var(--tone-bg-muted);
  color: var(--tone-ink);
  font-size: var(--tone-text-xs);
  font-weight: var(--tone-weight-semibold);
}

.tone-switcher-name {
  font-size: var(--tone-text-sm);
  font-weight: var(--tone-weight-semibold);
  color: var(--tone-ink);
}

.tone-switcher-chevron {
  color: var(--tone-ink-faint);
}

.tone-switcher-search {
  border: 1px solid var(--tone-border-subtle);
  border-radius: var(--tone-radius-sm);
  background-color: var(--tone-bg-muted);
}

.tone-switcher-input {
  font-size: var(--tone-text-xs);
  color: var(--tone-ink);
}

.tone-switcher-input::placeholder {
  color: var(--tone-ink-faint);
}

.tone-pub-tab {
  color: var(--tone-ink-secondary);
  font-size: var(--tone-text-sm);
  font-weight: var(--tone-weight-regular);
  transition: color var(--duration-fast) ease;
}

.tone-pub-tab-inner {
  border-radius: var(--tone-radius-md);
  corner-shape: var(--tone-corner-shape);
  transition: background-color var(--duration-fast) ease;
}

.tone-pub-tab:hover {
  color: var(--tone-ink);
}

.tone-pub-tab:hover .tone-pub-tab-inner {
  background-color: var(--tone-bg-hover);
}

.tone-pub-tab-icon {
  color: var(--tone-ink-faint);
  transition: color var(--duration-fast) ease;
}

.tone-pub-tab:hover .tone-pub-tab-icon,
.tone-pub-tab.is-active .tone-pub-tab-icon {
  color: var(--tone-ink);
}

.tone-pub-tab.is-active {
  color: var(--tone-ink);
  font-weight: var(--tone-weight-medium);
}

.tone-pub-tab-indicator {
  position: absolute;
  right: 10px;
  bottom: 0;
  left: 10px;
  height: 2px;
  border-radius: var(--tone-radius-pill);
  background-color: var(--tone-ink);
}

:global(.tone-popover-surface) {
  border-radius: var(--tone-radius-lg);
  corner-shape: var(--tone-corner-shape);
  background-color: var(--tone-bg-popover);
  border: 1px solid var(--tone-border);
  box-shadow: var(--tone-shadow-popover);
}
</style>
