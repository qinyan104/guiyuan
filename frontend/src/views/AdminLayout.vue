<script setup lang="ts">
import { BookOpen, FileText, Home, Loader2, LogOut, MoreHorizontal, Settings, Users } from 'lucide-vue-next'
import { computed, onMounted, ref, watch } from 'vue'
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
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarRail,
  SidebarSeparator,
  SidebarTrigger,
} from '@/components/ui/sidebar'
import { cn } from '@/lib/utils'
import { getRole, getUsername, isAdmin, logout } from '../api/auth'
import { listPublications, type PublicationSummary } from '../api/publication'
import AccountSettingsDialog from '../components/AccountSettingsDialog.vue'
import BrandMark from '../components/BrandMark.vue'
import DarkModeToggle from '../components/DarkModeToggle.vue'
import GlobalSearch from '../components/GlobalSearch.vue'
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

const recentPublications = ref<PublicationSummary[]>([])
const totalPublications = ref<number | null>(null)

const SPACE_TONES = [
  'bg-primary/10 text-primary',
  'bg-info/12 text-info',
  'bg-success/12 text-success',
  'bg-warning/15 text-warning',
  'bg-destructive/10 text-destructive',
]

function getTitleInitial(title?: string | null): string {
  const cleaned = (title || '').trim()
  if (!cleaned) return '谱'
  const shiIndex = cleaned.indexOf('氏')
  if (shiIndex > 0) return cleaned.charAt(shiIndex - 1)
  return cleaned[0]
}

async function loadSidebarPublications() {
  try {
    const pubs = await listPublications()
    if (Array.isArray(pubs)) {
      totalPublications.value = pubs.length
      recentPublications.value = pubs.slice(0, 5)
    }
  } catch {
    // 侧栏快捷入口静默降级，不阻断主页面渲染
  }
}

onMounted(() => {
  void loadSidebarPublications()
})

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

function openPublication(id: number) {
  router.push({ name: 'workbench', params: { id } })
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
  <SidebarProvider class="bg-muted/85 dark:bg-background">
    <!-- 官方 shadcn-vue Floating Sidebar（左右双圆角白卡浮动结构） -->
    <Sidebar
      variant="floating"
      collapsible="icon"
      class="[&_[data-sidebar=sidebar]]:rounded-xl [&_[data-sidebar=sidebar]]:border-border/75 [&_[data-sidebar=sidebar]]:shadow-2xs"
    >
      <SidebarHeader class="gap-2.5 px-3 pt-3 pb-2 group-data-[collapsible=icon]:px-2">
        <!-- 顶行：品牌标识 + 三个极轻工具图标（搜索 / 主题 / 折叠） -->
        <div class="flex items-center justify-between gap-1 group-data-[collapsible=icon]:justify-center">
          <button
            type="button"
            class="flex min-w-0 cursor-pointer items-center gap-2 rounded-lg px-1 py-0.5 text-left transition-colors outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring/30"
            @click="navigateTo('dashboard')"
          >
            <BrandMark size="sm" />
            <span class="truncate text-sm font-semibold tracking-tight text-foreground group-data-[collapsible=icon]:hidden">
              归源
            </span>
          </button>

          <div class="flex shrink-0 items-center gap-0.5 group-data-[collapsible=icon]:hidden">
            <GlobalSearch icon-trigger />
            <DarkModeToggle compact align="left" />
            <SidebarTrigger class="size-7 text-muted-foreground hover:text-foreground" />
          </div>
        </div>

        <!-- 展开态双列胶囊快切（工作台 / 我的族谱） -->
        <div class="grid grid-cols-2 gap-1 group-data-[collapsible=icon]:hidden">
          <button
            v-for="item in primaryNavItems"
            :key="item.key"
            data-slot="nav-item"
            type="button"
            :aria-current="activeRouteName === item.routeName ? 'page' : undefined"
            :class="cn(
              'nav-item flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-lg px-2 text-xs transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/30',
              activeRouteName === item.routeName
                ? 'is-active bg-muted font-medium text-foreground'
                : 'font-normal text-muted-foreground hover:bg-muted/50 hover:text-foreground',
            )"
            @click="navigateTo(item.routeName)"
          >
            <component
              :is="item.icon"
              :class="cn('size-3.5 shrink-0', activeRouteName === item.routeName ? 'text-foreground' : 'text-muted-foreground')"
            />
            <span class="truncate">{{ item.label }}</span>
          </button>
        </div>

        <!-- 折叠为图标栏时的核心导航按钮 -->
        <SidebarMenu class="hidden group-data-[collapsible=icon]:flex">
          <SidebarMenuItem v-for="item in primaryNavItems" :key="'icon-' + item.key">
            <SidebarMenuButton
              :is-active="activeRouteName === item.routeName"
              :tooltip="item.label"
              class="cursor-pointer"
              @click="navigateTo(item.routeName)"
            >
              <component :is="item.icon" />
              <span>{{ item.label }}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarSeparator class="mx-3 bg-border/60" />

      <SidebarContent aria-label="主工作区导航" class="px-1">
        <!-- 管理员核心管理项 -->
        <SidebarGroup v-if="adminNavItems.length > 0" class="py-2">
          <SidebarMenu>
            <SidebarMenuItem v-for="item in adminNavItems" :key="item.key">
              <SidebarMenuButton
                data-slot="nav-item"
                :is-active="activeRouteName === item.routeName"
                :tooltip="item.label"
                :class="cn('nav-item h-8.5 cursor-pointer rounded-lg text-[13px]', activeRouteName === item.routeName && 'is-active font-medium')"
                @click="navigateTo(item.routeName)"
              >
                <component :is="item.icon" class="size-4 text-muted-foreground" />
                <span>{{ item.label }}</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroup>

        <!-- 最近族谱快捷入口（对应参考图 Spaces 区域，一键直达画布） -->
        <SidebarGroup v-if="recentPublications.length > 0" class="py-2 group-data-[collapsible=icon]:hidden">
          <SidebarGroupLabel class="flex items-center justify-between px-2 text-[11px] font-medium text-muted-foreground/80">
            <span>最近族谱</span>
            <span v-if="totalPublications !== null" class="font-mono text-[11px] tabular-nums text-muted-foreground/70">
              {{ totalPublications }}
            </span>
          </SidebarGroupLabel>
          <SidebarMenu>
            <SidebarMenuItem v-for="(pub, idx) in recentPublications" :key="pub.id">
              <SidebarMenuButton
                class="h-8.5 cursor-pointer rounded-lg text-[13px] text-foreground/85 hover:text-foreground"
                @click="openPublication(pub.id)"
              >
                <span
                  :class="cn(
                    'flex size-5 shrink-0 items-center justify-center rounded-md font-serif text-[11px] font-semibold',
                    SPACE_TONES[idx % SPACE_TONES.length],
                  )"
                  aria-hidden="true"
                >
                  {{ getTitleInitial(pub.title) }}
                </span>
                <span class="truncate">{{ pub.title || '未命名族谱' }}</span>
                <SidebarMenuBadge class="font-mono text-[11px] font-normal tabular-nums text-muted-foreground/70">
                  v{{ pub.revision }}
                </SidebarMenuBadge>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter class="gap-1 px-2 pb-2.5">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              tooltip="账户设置"
              class="h-8.5 cursor-pointer rounded-lg text-[13px] text-muted-foreground hover:text-foreground"
              @click="goToSettings"
            >
              <Settings class="size-4" />
              <span>账户设置</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>

        <SidebarSeparator class="mx-1 my-1 bg-border/60" />

        <SidebarMenu>
          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger as-child>
                <SidebarMenuButton
                  size="lg"
                  class="user-profile-pill cursor-pointer rounded-lg data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
                >
                  <UserAvatar :name="currentUsername || '成员'" :seed="currentUsername" size="sm" />
                  <div class="grid flex-1 text-left text-xs leading-tight">
                    <span class="truncate font-medium text-foreground">{{ currentUsername || '成员' }}</span>
                    <span class="truncate text-[11px] text-muted-foreground">{{ currentRoleLabel }}</span>
                  </div>
                  <MoreHorizontal class="ml-auto size-4 text-muted-foreground" />
                </SidebarMenuButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                class="user-popover w-(--reka-dropdown-menu-trigger-width) min-w-52 rounded-xl"
                side="right"
                align="end"
                :side-offset="8"
              >
                <DropdownMenuLabel class="p-0 font-normal">
                  <div class="flex items-center gap-2 px-2 py-1.5 text-left text-sm">
                    <UserAvatar :name="currentUsername || '成员'" :seed="currentUsername" size="sm" />
                    <div class="grid flex-1 text-left text-xs leading-tight">
                      <span class="truncate font-semibold text-foreground">{{ currentUsername || '成员' }}</span>
                      <span class="truncate text-[11px] text-muted-foreground">{{ currentRoleLabel }}</span>
                    </div>
                  </div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem class="menu-item cursor-pointer" @select="goToSettings">
                  <Settings class="mr-2 size-4 text-muted-foreground" />
                  账户设置
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  class="menu-item danger cursor-pointer text-destructive focus:bg-destructive/10 focus:text-destructive"
                  @select="handleLogout"
                >
                  <LogOut class="mr-2 size-4" />
                  安全退出
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>

      <SidebarRail />
    </Sidebar>

    <!-- 右侧独立浮起圆角纯白画布 -->
    <SidebarInset class="min-w-0 overflow-hidden bg-card md:my-2 md:mr-2 md:min-h-[calc(100svh-1rem)] md:rounded-xl md:border md:border-border/75 md:shadow-2xs">
      <!-- 极净顶栏：左侧仅面包屑（侧栏收起或移动端时显示展开按钮），右侧仅当前页主操作 -->
      <header class="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-border/55 px-5 lg:px-7">
        <div class="flex min-w-0 items-center gap-2">
          <SidebarTrigger
            class="-ml-1.5 size-7 text-muted-foreground hover:text-foreground md:hidden md:group-has-[[data-collapsible=icon]]/sidebar-wrapper:inline-flex"
          />
          <Breadcrumb>
            <BreadcrumbList class="gap-1.5 text-[13px]">
              <BreadcrumbItem class="hidden sm:inline-flex">
                <BreadcrumbLink as-child>
                  <button
                    type="button"
                    class="cursor-pointer border-0 bg-transparent p-0 text-muted-foreground transition-colors hover:text-foreground"
                    @click="navigateTo('dashboard')"
                  >
                    归源
                  </button>
                </BreadcrumbLink>
              </BreadcrumbItem>
              <BreadcrumbSeparator class="hidden text-muted-foreground/50 sm:inline-flex">/</BreadcrumbSeparator>
              <BreadcrumbItem>
                <BreadcrumbPage class="flex items-center gap-2">
                  <h1 v-if="displayTitle" class="m-0 text-[13px] font-medium text-foreground">
                    {{ displayTitle }}
                  </h1>
                  <span
                    v-if="displayBadge"
                    class="inline-flex items-center rounded-full bg-muted px-2 py-0.5 text-[11px] font-normal tabular-nums text-muted-foreground"
                  >
                    {{ displayBadge }}
                  </span>
                </BreadcrumbPage>
              </BreadcrumbItem>
            </BreadcrumbList>
          </Breadcrumb>
        </div>

        <div
          ref="actionsTargetRef"
          :class="cn('flex shrink-0 items-center gap-2', !headerContext.hasActions.value && 'hidden')"
        />
      </header>

      <div class="flex flex-1 flex-col overflow-y-auto">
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
