<script setup lang="ts">
import { Loader2, LogOut, Settings } from 'lucide-vue-next'
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'
import { getRole, getUsername, isAdmin, logout } from '../api/auth'
import { isDesktopMode } from '../api/desktopMode'
import AccountSettingsDialog from '../components/AccountSettingsDialog.vue'
import BrandMark from '../components/BrandMark.vue'
import DarkModeToggle from '../components/DarkModeToggle.vue'
import UserAvatar from '../components/UserAvatar.vue'
import { provideAdminHeader } from '../composables/useAdminHeader'
import { useActivePublicationStore } from '../stores/activePublication'
import { useLexiconStore } from '../stores/lexicon'
import { useUiStore } from '../stores/ui'

const router = useRouter()
const route = useRoute()

const lexiconStore = useLexiconStore()
const uiStore = useUiStore()
const activePublicationStore = useActivePublicationStore()
const lexicon = computed(() => lexiconStore.lexicon)
const currentUsername = computed(() => getUsername() ?? '')
const currentRoleLabel = computed(() => {
  if (isDesktopMode()) return '离线单机版'
  const role = getRole()
  if (role === 'SUPER_ADMIN') return '超级管理员'
  if (role === 'ADMIN') return '管理员'
  return '家族成员'
})

const actionsTargetRef = ref<HTMLElement | null>(null)
const headerContext = provideAdminHeader(actionsTargetRef)

interface NavItem {
  key: string
  label: string
  routeName: string
  adminOnly?: boolean
}

const navItems = computed<NavItem[]>(() => [
  { key: 'dashboard', label: lexicon.value.dashboard.label, routeName: 'dashboard' },
  { key: 'publications', label: lexicon.value.publications.label, routeName: 'publications' },
  { key: 'users', label: lexicon.value.users.label, routeName: 'admin-users', adminOnly: true },
  { key: 'logs', label: lexicon.value.logs.label, routeName: 'admin-logs', adminOnly: true },
])

const visibleNavItems = computed(() =>
  navItems.value.filter(item => {
    if (isDesktopMode() && item.adminOnly) return false
    return !item.adminOnly || isAdmin()
  }),
)
const activeRouteName = computed(() => route.name as string)

const fallbackRouteTitle = computed(() => {
  switch (activeRouteName.value) {
    case 'dashboard':
      return lexicon.value.dashboard.headerTitle
    case 'publications':
      return lexicon.value.publications.headerTitle
    case 'admin-users':
      return lexicon.value.users.headerTitle
    case 'admin-logs':
      return lexicon.value.logs.headerTitle
    case 'settings':
      return '账户设置'
    case 'profile-edit':
      return '个人信息'
    default:
      return ''
  }
})

const displayTitle = computed(() => headerContext.meta.title || fallbackRouteTitle.value)
const displayBadge = computed(() => headerContext.meta.badge)

watch(
  () => route.fullPath,
  () => {
    headerContext.resetMeta()
  },
)

onMounted(() => {
  void uiStore.loadCurrentAccountAvatar()
})

function navigateTo(routeName: string) {
  router.push({ name: routeName })
}

async function handleLogout() {
  await logout()
  activePublicationStore.reset()
  uiStore.resetCurrentAvatar()
  await router.push({ name: 'login' })
}

function goToSettings() {
  uiStore.openSettingsDialog()
}
</script>

<template>
  <div class="tone-shell flex min-h-dvh w-full flex-col">
    <!-- Vercel / GitHub 风格统一顶部横向导航（与单谱顶栏同源） -->
    <header class="tone-topbar sticky top-0 shrink-0">
      <div class="mx-auto flex h-[52px] w-full max-w-[1280px] items-center justify-between gap-4 px-5 lg:px-7">
        <!-- 左侧：品牌 + 横向主导航 -->
        <div class="flex min-w-0 items-center gap-3">
          <button
            data-slot="brand-trigger"
            type="button"
            class="tone-brand-btn tone-focus flex shrink-0 cursor-pointer items-center gap-2 border-0 bg-transparent px-1.5 py-1 text-left"
            @click="navigateTo('dashboard')"
          >
            <BrandMark size="sm" />
            <span class="tone-brand-name">归源</span>
          </button>

          <span class="tone-topbar-sep hidden h-4 w-px sm:inline-block" aria-hidden="true" />

          <nav
            aria-label="主工作区"
            data-slot="global-nav"
            class="tone-no-scrollbar flex min-w-0 items-center gap-1 overflow-x-auto"
          >
            <button
              v-for="item in visibleNavItems"
              :key="item.key"
              type="button"
              data-slot="nav-item"
              :data-active="activeRouteName === item.routeName"
              :aria-current="activeRouteName === item.routeName ? 'page' : undefined"
              :class="
                cn(
                  'nav-item tone-lobby-pill tone-focus inline-flex h-8 shrink-0 cursor-pointer items-center border-0 bg-transparent px-3 whitespace-nowrap',
                  activeRouteName === item.routeName && 'is-active',
                )
              "
              @click="navigateTo(item.routeName)"
            >
              <span>{{ item.label }}</span>
            </button>
          </nav>
        </div>

        <!-- 右侧：页面专属动作 + 主题切换 + 账户头像 -->
        <div class="flex shrink-0 items-center gap-2">
          <div
            ref="actionsTargetRef"
            :class="cn('flex shrink-0 items-center gap-2', !headerContext.hasActions.value && 'hidden')"
          />

          <span
            v-if="headerContext.hasActions.value"
            class="tone-topbar-sep hidden h-4 w-px sm:inline-block"
            aria-hidden="true"
          />

          <DarkModeToggle compact align="right" />

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                class="user-profile-pill tone-account-btn tone-focus inline-flex size-8 cursor-pointer items-center justify-center border-0 bg-transparent p-0"
                :title="currentUsername || '成员'"
                aria-label="账户菜单"
              >
                <UserAvatar :src="uiStore.currentAvatarUrl" :name="currentUsername || '成员'" :seed="currentUsername" size="sm" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              class="user-popover tone-popover-surface min-w-52"
              side="bottom"
              align="end"
              :sideOffset="8"
            >
              <DropdownMenuLabel class="p-0 font-normal">
                <div class="flex items-center gap-2 px-2 py-1.5 text-left text-sm">
                  <UserAvatar :src="uiStore.currentAvatarUrl" :name="currentUsername || '成员'" :seed="currentUsername" size="sm" />
                  <div class="grid flex-1 text-left leading-tight">
                    <span class="tone-account-name truncate">{{ currentUsername || '成员' }}</span>
                    <span class="tone-account-role truncate">{{ currentRoleLabel }}</span>
                  </div>
                </div>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem class="menu-item cursor-pointer" @select="goToSettings">
                <Settings :stroke-width="1.5" class="mr-2 size-4 text-muted-foreground" />
                {{ isDesktopMode() ? '数据备份与还原' : '账户设置' }}
              </DropdownMenuItem>
              <template v-if="!isDesktopMode()">
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  class="menu-item danger cursor-pointer text-destructive focus:bg-destructive/10 focus:text-destructive"
                  @select="handleLogout"
                >
                  <LogOut :stroke-width="1.5" class="mr-2 size-4" />
                  安全退出
                </DropdownMenuItem>
              </template>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </header>

    <!-- 主内容区：宽敞居中 + 思源宋体人文标题 -->
    <main class="flex flex-1 flex-col">
      <div class="mx-auto w-full max-w-[1280px] px-5 pt-6 pb-10 lg:px-7">
        <div v-if="displayTitle" class="mb-5 flex items-baseline gap-2.5">
          <h1 class="tone-editorial-title m-0">{{ displayTitle }}</h1>
          <span
            v-if="displayBadge"
            class="tone-capsule-badge inline-flex items-center px-2 py-0.5 tabular-nums"
          >
            {{ displayBadge }}
          </span>
        </div>

        <router-view v-slot="{ Component }">
          <component :is="Component" v-if="Component" :key="route.fullPath" />
          <div v-else key="route-loading" class="flex h-64 items-center justify-center gap-2.5 text-sm text-muted-foreground">
            <Loader2 class="size-4 animate-spin text-primary" />
            <span>Loading page for {{ route.fullPath }}...</span>
          </div>
        </router-view>
      </div>
    </main>

    <AccountSettingsDialog v-model:visible="uiStore.settingsDialogOpen" />
  </div>
</template>

<style scoped>
.tone-shell {
  background-color: var(--tone-bg-surface);
  color: var(--tone-ink);
  font-family: var(--tone-font-sans);
}

.tone-topbar {
  z-index: var(--tone-z-header);
  background-color: var(--tone-bg-sidebar);
  border-bottom: 1px solid var(--tone-border);
}

.tone-topbar-sep {
  background-color: var(--tone-border);
}

.tone-brand-btn {
  border-radius: var(--tone-radius-md);
  corner-shape: var(--tone-corner-shape);
  transition: background-color var(--duration-fast) ease;
}

.tone-brand-btn:hover {
  background-color: var(--tone-bg-hover);
}

.tone-brand-name {
  font-family: var(--tone-font-display);
  font-size: var(--tone-text-caption);
  font-weight: var(--tone-weight-semibold);
  letter-spacing: var(--tone-tracking-heading);
  color: var(--tone-ink);
}

.tone-editorial-title {
  font-family: var(--tone-font-display);
  font-size: 20px;
  font-weight: var(--tone-weight-semibold);
  letter-spacing: var(--tone-tracking-heading);
  color: var(--tone-ink);
}

.tone-lobby-pill {
  border-radius: var(--tone-radius-md);
  corner-shape: var(--tone-corner-shape);
  color: var(--tone-ink-secondary);
  font-size: var(--tone-text-sm);
  font-weight: var(--tone-weight-regular);
  transition:
    background-color var(--duration-fast) ease,
    color var(--duration-fast) ease,
    box-shadow var(--duration-fast) ease;
}

.tone-lobby-pill:hover {
  background-color: var(--tone-bg-hover);
  color: var(--tone-ink);
}

.tone-lobby-pill.is-active {
  background-color: var(--tone-bg-muted);
  color: var(--tone-ink);
  font-weight: var(--tone-weight-semibold);
}

:global([data-theme='dark']) .tone-lobby-pill.is-active,
:global(.dark) .tone-lobby-pill.is-active {
  background-color: var(--tone-bg-selected);
}

.tone-account-btn {
  border-radius: var(--tone-radius-pill);
  transition: background-color var(--duration-fast) ease;
}

.tone-account-btn:hover,
.tone-account-btn[data-state='open'] {
  background-color: var(--tone-bg-hover);
}

.tone-account-name {
  font-size: var(--tone-text-sm);
  font-weight: var(--tone-weight-medium);
  color: var(--tone-ink);
}

.tone-account-role {
  font-size: var(--tone-text-xs);
  font-weight: var(--tone-weight-regular);
  color: var(--tone-ink-faint);
}

.tone-capsule-badge {
  border-radius: var(--tone-radius-pill);
  corner-shape: superellipse(1.06);
  background-color: var(--tone-bg-muted);
  color: var(--tone-ink-muted);
  font-size: var(--tone-text-xs);
  font-weight: var(--tone-weight-regular);
}

:global(.tone-popover-surface) {
  border-radius: var(--tone-radius-lg);
  corner-shape: var(--tone-corner-shape);
  background-color: var(--tone-bg-popover);
  border: 1px solid var(--tone-border);
  box-shadow: var(--tone-shadow-popover);
}
</style>
