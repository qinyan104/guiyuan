<script setup lang="ts">
import { BookOpen, FileText, Home, Loader2, LogOut, MoreHorizontal, Settings, Users } from 'lucide-vue-next'
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from '@/components/ui/breadcrumb'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
} from '@/components/ui/sidebar'
import { cn } from '@/lib/utils'
import { getRole, getUsername, isAdmin, logout } from '../api/auth'
import AccountSettingsDialog from '../components/AccountSettingsDialog.vue'
import BrandMark from '../components/BrandMark.vue'
import DarkModeToggle from '../components/DarkModeToggle.vue'
import UserAvatar from '../components/UserAvatar.vue'
import { provideAdminHeader } from '../composables/useAdminHeader'
import { useLexiconStore } from '../stores/lexicon'
import { useUiStore } from '../stores/ui'

const router = useRouter()
const route = useRoute()

const lexiconStore = useLexiconStore()
const uiStore = useUiStore()
const lexicon = computed(() => lexiconStore.lexicon)
const currentUsername = computed(() => getUsername() ?? '')
const currentRoleLabel = computed(() => {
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
  icon: typeof Home
  adminOnly?: boolean
}

const navItems = computed<NavItem[]>(() => [
  { key: 'dashboard', label: lexicon.value.dashboard.label, routeName: 'dashboard', icon: Home },
  { key: 'publications', label: lexicon.value.publications.label, routeName: 'publications', icon: BookOpen },
  { key: 'users', label: lexicon.value.users.label, routeName: 'admin-users', icon: Users, adminOnly: true },
  { key: 'logs', label: lexicon.value.logs.label, routeName: 'admin-logs', icon: FileText, adminOnly: true },
])

const primaryNavItems = computed(() => navItems.value.filter(item => !item.adminOnly))
const adminNavItems = computed(() => (isAdmin() ? navItems.value.filter(item => item.adminOnly) : []))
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
    case 'admin-accounts':
      return '人物认领管理'
    case 'admin-reviews':
      return '审批中心'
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

function navigateTo(routeName: string) {
  router.push({ name: routeName })
}

async function handleLogout() {
  await logout()
  await router.push({ name: 'login' })
}

function goToSettings() {
  uiStore.openSettingsDialog()
}
</script>

<template>
  <SidebarProvider class="tone-shell">
    <!-- Tone UI 纯净中性色平齐侧栏 -->
    <Sidebar
      variant="sidebar"
      collapsible="icon"
      class="tone-sidebar-host"
    >
      <!-- 顶行：仅品牌 + 折叠，与右侧顶栏等高 48px -->
      <SidebarHeader class="tone-sidebar-header gap-0 p-0">
        <div class="tone-sidebar-brand-row flex h-12 items-center justify-between gap-2 px-3 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-2">
          <button
            data-slot="brand-trigger"
            type="button"
            class="tone-brand-btn tone-focus flex min-w-0 cursor-pointer items-center gap-2 border-0 bg-transparent px-1.5 py-1 text-left transition-colors outline-none"
            @click="navigateTo('dashboard')"
          >
            <BrandMark size="sm" />
            <span class="tone-brand-name truncate group-data-[collapsible=icon]:hidden">
              归源
            </span>
          </button>

          <SidebarTrigger class="tone-icon-btn tone-focus size-7 group-data-[collapsible=icon]:hidden" />
        </div>
      </SidebarHeader>

      <SidebarContent aria-label="主工作区导航" class="tone-no-scrollbar px-3 py-3 group-data-[collapsible=icon]:px-2">
        <!-- 核心导航 -->
        <SidebarGroup class="p-0">
          <SidebarMenu class="gap-0.5">
            <SidebarMenuItem v-for="item in primaryNavItems" :key="item.key">
              <SidebarMenuButton
                data-slot="nav-item"
                :is-active="activeRouteName === item.routeName"
                :tooltip="item.label"
                :aria-current="activeRouteName === item.routeName ? 'page' : undefined"
                :class="cn('nav-item tone-nav-item tone-focus', activeRouteName === item.routeName && 'is-active')"
                @click="navigateTo(item.routeName)"
              >
                <component :is="item.icon" :stroke-width="1.5" class="tone-nav-icon size-4 shrink-0" />
                <span class="truncate">{{ item.label }}</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroup>

        <!-- 管理员入口（仅靠留白分层，零多余分割线） -->
        <SidebarGroup v-if="adminNavItems.length > 0" class="mt-4 p-0">
          <SidebarMenu class="gap-0.5">
            <SidebarMenuItem v-for="item in adminNavItems" :key="item.key">
              <SidebarMenuButton
                data-slot="nav-item"
                :is-active="activeRouteName === item.routeName"
                :tooltip="item.label"
                :aria-current="activeRouteName === item.routeName ? 'page' : undefined"
                :class="cn('nav-item tone-nav-item tone-focus', activeRouteName === item.routeName && 'is-active')"
                @click="navigateTo(item.routeName)"
              >
                <component :is="item.icon" :stroke-width="1.5" class="tone-nav-icon size-4 shrink-0" />
                <span class="truncate">{{ item.label }}</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroup>
      </SidebarContent>

      <!-- 极简底部账户行：单行显示（设置与退出收纳进菜单） -->
      <SidebarFooter class="tone-sidebar-footer px-3 py-2.5 group-data-[collapsible=icon]:px-2">
        <SidebarMenu>
          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger as-child>
                <SidebarMenuButton
                  class="user-profile-pill tone-account-btn tone-focus h-9 cursor-pointer px-2"
                >
                  <UserAvatar :name="currentUsername || '成员'" :seed="currentUsername" size="sm" />
                  <span class="tone-account-name min-w-0 flex-1 truncate text-left group-data-[collapsible=icon]:hidden">
                    {{ currentUsername || '成员' }}
                  </span>
                  <MoreHorizontal :stroke-width="1.5" class="tone-nav-icon ml-auto size-4 shrink-0 group-data-[collapsible=icon]:hidden" />
                </SidebarMenuButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                class="user-popover tone-popover-surface w-(--reka-dropdown-menu-trigger-width) min-w-52"
                side="right"
                align="end"
                :side-offset="8"
              >
                <DropdownMenuLabel class="p-0 font-normal">
                  <div class="flex items-center gap-2 px-2 py-1.5 text-left text-sm">
                    <UserAvatar :name="currentUsername || '成员'" :seed="currentUsername" size="sm" />
                    <div class="grid flex-1 text-left leading-tight">
                      <span class="tone-account-name truncate">{{ currentUsername || '成员' }}</span>
                      <span class="tone-account-role truncate">{{ currentRoleLabel }}</span>
                    </div>
                  </div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem class="menu-item cursor-pointer" @select="goToSettings">
                  <Settings :stroke-width="1.5" class="mr-2 size-4 text-muted-foreground" />
                  账户设置
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  class="menu-item danger cursor-pointer text-destructive focus:bg-destructive/10 focus:text-destructive"
                  @select="handleLogout"
                >
                  <LogOut :stroke-width="1.5" class="mr-2 size-4" />
                  安全退出
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>

      <SidebarRail />
    </Sidebar>

    <!-- 右侧平齐纯净主画布：文档级自然滚动 + 吸顶顶栏 -->
    <SidebarInset class="tone-inset-surface min-w-0 overflow-x-clip">
      <!-- 极净顶栏：与左侧品牌行等高 48px，水平发丝边对齐 -->
      <header class="tone-topbar sticky top-0 flex h-12 shrink-0 items-center justify-between gap-3 px-5 lg:px-7">
        <div class="flex min-w-0 items-center gap-2">
          <SidebarTrigger
            class="tone-icon-btn tone-focus -ml-1.5 size-7 md:hidden md:group-has-[[data-collapsible=icon]]/sidebar-wrapper:inline-flex"
          />
          <Breadcrumb>
            <BreadcrumbList class="gap-1.5 text-[13px]">
              <BreadcrumbItem class="hidden sm:inline-flex">
                <BreadcrumbLink as-child>
                  <button
                    type="button"
                    class="tone-crumb-link tone-focus cursor-pointer border-0 bg-transparent p-0 transition-colors"
                    @click="navigateTo('dashboard')"
                  >
                    归源
                  </button>
                </BreadcrumbLink>
              </BreadcrumbItem>
              <BreadcrumbSeparator class="tone-crumb-sep hidden sm:inline-flex">/</BreadcrumbSeparator>
              <BreadcrumbItem>
                <BreadcrumbPage class="flex items-center gap-2">
                  <h1 v-if="displayTitle" class="tone-page-title m-0">
                    {{ displayTitle }}
                  </h1>
                  <span
                    v-if="displayBadge"
                    class="tone-capsule-badge inline-flex items-center px-2 py-0.5 tabular-nums"
                  >
                    {{ displayBadge }}
                  </span>
                </BreadcrumbPage>
              </BreadcrumbItem>
            </BreadcrumbList>
          </Breadcrumb>
        </div>

        <div class="flex shrink-0 items-center gap-2">
          <div
            ref="actionsTargetRef"
            :class="cn('flex shrink-0 items-center gap-2', !headerContext.hasActions.value && 'hidden')"
          />
          <DarkModeToggle compact align="right" />
        </div>
      </header>

      <div class="flex flex-1 flex-col">
        <div class="mx-auto w-full max-w-[1240px] px-5 py-5 lg:px-7">
          <router-view v-slot="{ Component }">
            <component :is="Component" v-if="Component" :key="route.fullPath" />
            <div v-else key="route-loading" class="flex h-64 items-center justify-center gap-2.5 text-sm text-muted-foreground">
              <Loader2 class="size-4 animate-spin text-primary" />
              <span>Loading page for {{ route.fullPath }}...</span>
            </div>
          </router-view>
        </div>
      </div>
    </SidebarInset>

    <AccountSettingsDialog v-model:visible="uiStore.settingsDialogOpen" />
  </SidebarProvider>
</template>

<style scoped>
/* Tone UI 纯净中性色应用壳层（亮/暗双主题自动切换） */
.tone-shell {
  background-color: var(--tone-bg-surface);
  color: var(--tone-ink);
  font-family: var(--tone-font-sans);
}

.tone-sidebar-host :deep([data-sidebar='sidebar']) {
  background-color: var(--tone-bg-sidebar);
  color: var(--tone-ink);
  border-right: 1px solid var(--tone-border);
  box-shadow: none;
}

.tone-sidebar-brand-row {
  border-bottom: 1px solid var(--tone-border-subtle);
}

.tone-brand-btn {
  border-radius: var(--tone-radius-md);
  corner-shape: var(--tone-corner-shape);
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

.tone-icon-btn {
  color: var(--tone-ink-faint);
  border-radius: var(--tone-radius-sm);
  corner-shape: var(--tone-corner-shape);
}

.tone-icon-btn:hover {
  background-color: var(--tone-bg-hover);
  color: var(--tone-ink);
}

/* 单列导航项：克制留白 + 柔和抬起选中态 */
.tone-nav-item {
  height: 34px;
  padding: 0 10px;
  gap: 10px;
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

.tone-nav-item:hover {
  background-color: var(--tone-bg-hover);
  color: var(--tone-ink);
}

.tone-nav-item .tone-nav-icon {
  color: var(--tone-ink-faint);
  transition: color var(--duration-fast) ease;
}

.tone-nav-item:hover .tone-nav-icon {
  color: var(--tone-ink-secondary);
}

.tone-nav-item.is-active,
.tone-nav-item[data-active='true'] {
  background-color: var(--tone-bg-surface);
  color: var(--tone-ink);
  font-weight: var(--tone-weight-medium);
  box-shadow: var(--tone-shadow-xs), 0 0 0 1px var(--tone-border-subtle), var(--tone-specular-top);
}

.tone-nav-item.is-active .tone-nav-icon,
.tone-nav-item[data-active='true'] .tone-nav-icon {
  color: var(--tone-ink);
}

:global([data-theme='dark']) .tone-nav-item.is-active,
:global([data-theme='dark']) .tone-nav-item[data-active='true'],
:global(.dark) .tone-nav-item.is-active,
:global(.dark) .tone-nav-item[data-active='true'] {
  background-color: var(--tone-bg-selected);
  box-shadow: var(--tone-specular-top);
}

.tone-sidebar-footer {
  border-top: 0;
}

.tone-account-btn {
  border-radius: var(--tone-radius-md);
  corner-shape: var(--tone-corner-shape);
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

/* 右侧画布与对齐顶栏 */
.tone-inset-surface {
  background-color: var(--tone-bg-surface);
  color: var(--tone-ink);
}

.tone-topbar {
  z-index: var(--tone-z-header);
  background-color: var(--tone-bg-surface);
  border-bottom: 1px solid var(--tone-border-subtle);
}

.tone-crumb-link {
  color: var(--tone-ink-faint);
  font-size: var(--tone-text-sm);
}

.tone-crumb-link:hover {
  color: var(--tone-ink);
}

.tone-crumb-sep {
  color: var(--tone-ink-faint);
  opacity: 0.45;
}

.tone-page-title {
  font-size: var(--tone-text-sm);
  font-weight: var(--tone-weight-medium);
  color: var(--tone-ink);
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
