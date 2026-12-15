<script setup lang="ts">
import { BookOpen, ChevronDown, FileText, Home, Loader2, LogOut, Settings, Users } from 'lucide-vue-next'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { cn } from '@/lib/utils'
import { getUsername, isAdmin, logout } from '../api/auth'
import AccountSettingsDialog from '../components/AccountSettingsDialog.vue'
import DarkModeToggle from '../components/DarkModeToggle.vue'
import GlobalSearch from '../components/GlobalSearch.vue'
import UserAvatar from '../components/UserAvatar.vue'
import { useLexiconStore } from '../stores/lexicon'
import { useUiStore } from '../stores/ui'

const router = useRouter()
const route = useRoute()

const lexiconStore = useLexiconStore()
const uiStore = useUiStore()
const lexicon = computed(() => lexiconStore.lexicon)
const currentUsername = computed(() => getUsername() ?? '')

interface NavItem {
  key: string
  label: string
  routeName: string
  icon: typeof Home
  adminOnly?: boolean
}

const navItems = computed<NavItem[]>(() => [
  { key: 'dashboard', label: lexicon.value.dashboard.label, routeName: 'dashboard', icon: Home },
  { key: 'publications', label: lexicon.value.publications.label, routeName: 'publications', icon: BookOpen },
  { key: 'users', label: lexicon.value.users.label, routeName: 'admin-users', icon: Users, adminOnly: true },
  { key: 'logs', label: lexicon.value.logs.label, routeName: 'admin-logs', icon: FileText, adminOnly: true },
])

const visibleNavItems = computed(() => navItems.value.filter(item => !item.adminOnly || isAdmin()))
const activeRouteName = computed(() => route.name as string)

function navigateTo(routeName: string) {
  router.push({ name: routeName })
}

async function handleLogout() {
  await logout()
  userDropdownOpen.value = false
  await router.push({ name: 'login' })
}

function goToSettings() {
  userDropdownOpen.value = false
  uiStore.openSettingsDialog()
}

const userDropdownOpen = ref(false)
const userDropdownRoot = ref<HTMLElement | null>(null)

function toggleUserDropdown() {
  userDropdownOpen.value = !userDropdownOpen.value
}

function onUserClickOutside(e: MouseEvent) {
  if (userDropdownOpen.value && userDropdownRoot.value && !userDropdownRoot.value.contains(e.target as Node)) {
    userDropdownOpen.value = false
  }
}

onMounted(() => {
  document.addEventListener('click', onUserClickOutside, { capture: true })
})

onBeforeUnmount(() => {
  document.removeEventListener('click', onUserClickOutside, { capture: true })
})
</script>

<template>
  <div class="flex h-screen w-screen flex-col overflow-hidden bg-background text-foreground md:flex-row">
    <!-- 左侧标准 shadcn 侧边栏 -->
    <aside class="flex shrink-0 flex-row items-center justify-between border-b border-border bg-card px-4 py-2.5 md:w-56 md:flex-col md:items-stretch md:justify-start md:border-r md:border-b-0 md:p-0">
      <div class="flex items-center gap-2.5 md:h-14 md:border-b md:border-border md:px-4">
        <div class="flex size-8 shrink-0 items-center justify-center rounded-md bg-primary font-serif text-sm font-semibold text-primary-foreground">
          {{ lexicon.logo.seal }}
        </div>
        <div class="hidden min-w-0 flex-col md:flex">
          <span class="truncate text-sm font-semibold leading-tight text-foreground">{{ lexicon.logo.title }}</span>
          <span class="truncate text-[11px] text-muted-foreground">{{ lexicon.logo.subtitle }}</span>
        </div>
      </div>

      <nav class="flex flex-row items-center gap-1 overflow-x-auto md:flex-1 md:flex-col md:items-stretch md:gap-1 md:p-3" aria-label="主工作区导航">
        <div class="mb-1 hidden px-2.5 text-[11px] font-medium text-muted-foreground md:block">导航</div>
        <button
          v-for="item in visibleNavItems"
          :key="item.key"
          data-slot="nav-item"
          type="button"
          :class="cn(
            'nav-item flex h-9 cursor-pointer items-center gap-2.5 rounded-md px-2.5 text-left text-sm transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring md:w-full',
            activeRouteName === item.routeName
              ? 'is-active bg-accent font-medium text-accent-foreground'
              : 'font-normal text-muted-foreground hover:bg-accent/60 hover:text-foreground',
          )"
          @click="navigateTo(item.routeName)"
        >
          <component
            :is="item.icon"
            :class="cn('size-4 shrink-0', activeRouteName === item.routeName ? 'text-primary' : 'text-muted-foreground')"
          />
          <span class="whitespace-nowrap">{{ item.label }}</span>
        </button>
      </nav>

      <div class="mt-auto hidden border-t border-border px-4 py-3 md:block">
        <p class="m-0 text-xs leading-relaxed text-muted-foreground">{{ lexicon.footerQuote }}</p>
      </div>
    </aside>

    <!-- 右侧主内容区 -->
    <main class="flex min-w-0 flex-1 flex-col overflow-hidden bg-background">
      <!-- 顶部栏 -->
      <header class="sticky top-0 z-20 flex h-14 shrink-0 items-center justify-between gap-4 border-b border-border bg-card px-6">
        <div class="min-w-0 flex-1">
          <GlobalSearch />
        </div>

        <div class="flex shrink-0 items-center gap-2">
          <DarkModeToggle />

          <div class="mx-1 h-4 w-px bg-border" aria-hidden="true" />

          <!-- 用户菜单 -->
          <div ref="userDropdownRoot" class="relative" @keydown.esc="userDropdownOpen = false">
            <button
              data-slot="dropdown-menu-trigger"
              type="button"
              :class="cn(
                'user-profile-pill flex h-9 cursor-pointer items-center gap-2 rounded-md border border-transparent bg-transparent py-1 pr-2.5 pl-1.5 text-sm text-foreground transition-colors outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/30',
                userDropdownOpen && 'is-open border-border bg-accent/60',
              )"
              @click="toggleUserDropdown"
            >
              <UserAvatar :name="currentUsername || '成员'" :seed="currentUsername" size="sm" />
              <span class="hidden max-w-[110px] truncate text-sm font-medium sm:inline">{{ currentUsername || '成员' }}</span>
              <ChevronDown
                :class="cn('size-3.5 text-muted-foreground transition-transform duration-150', userDropdownOpen && 'rotate-180')"
              />
            </button>

            <Transition name="fade">
              <div
                v-if="userDropdownOpen"
                class="user-popover absolute top-[calc(100%+6px)] right-0 z-[2100] w-48 origin-top-right rounded-xl border border-border bg-popover p-1 text-popover-foreground shadow-md"
              >
                <div class="border-b border-border px-2.5 py-2">
                  <span class="block text-[11px] text-muted-foreground">当前账号</span>
                  <div class="mt-0.5 truncate text-sm font-medium text-foreground">{{ currentUsername || '成员' }}</div>
                </div>
                <div class="mt-1 flex flex-col gap-0.5">
                  <button
                    type="button"
                    class="menu-item flex w-full cursor-pointer items-center gap-2 rounded-sm px-2.5 py-1.5 text-left text-sm text-foreground transition-colors hover:bg-accent"
                    @click="goToSettings"
                  >
                    <Settings class="size-4 text-muted-foreground" />
                    账户设置
                  </button>
                  <div class="my-1 h-px bg-border" />
                  <button
                    type="button"
                    class="menu-item danger flex w-full cursor-pointer items-center gap-2 rounded-sm px-2.5 py-1.5 text-left text-sm text-destructive transition-colors hover:bg-destructive/10"
                    @click="handleLogout"
                  >
                    <LogOut class="size-4" />
                    安全退出
                  </button>
                </div>
              </div>
            </Transition>
          </div>
        </div>
      </header>

      <!-- 统一页面容器（保证所有子页面左右对齐、上下间距完全一致，切页零跳动） -->
      <div class="min-h-0 flex-1 overflow-y-auto">
        <div class="mx-auto w-full max-w-[1320px] px-6 py-5 lg:px-8">
          <router-view v-slot="{ Component }">
            <component :is="Component" v-if="Component" :key="route.fullPath" />
            <div v-else key="route-loading" class="flex h-64 items-center justify-center gap-2.5 text-sm text-muted-foreground">
              <Loader2 class="size-4 animate-spin text-primary" />
              <span>Loading page for {{ route.fullPath }}...</span>
            </div>
          </router-view>
        </div>
      </div>
    </main>

    <!-- 居中账户设置弹窗（不离开当前页面） -->
    <AccountSettingsDialog v-model:visible="uiStore.settingsDialogOpen" />
  </div>
</template>
