<script setup lang="ts">
import { Eye, EyeOff, KeyRound, Loader2, Lock, Plus, RotateCcw, Search, Sparkles, Trash2, X } from 'lucide-vue-next'
import { computed, onMounted, ref, watch } from 'vue'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { cn } from '@/lib/utils'
import {
  adminBatchDeleteUsers,
  adminChangeRole,
  adminCreateUser,
  adminDeleteUser,
  adminListUsers,
  adminResetPassword,
  type AdminUser,
} from '../api/admin'
import { isSuperAdmin } from '../api/auth'
import { getUserErrorMessage } from '../api/http'
import AdminUserCreateForm from '../components/AdminUserCreateForm.vue'
import AppSelect from '../components/AppSelect.vue'
import BaseButton from '../components/BaseButton.vue'
import BaseDialog from '../components/BaseDialog.vue'
import BaseEmptyState from '../components/BaseEmptyState.vue'
import BaseTag from '../components/BaseTag.vue'
import ConfirmDialog from '../components/ConfirmDialog.vue'
import PoeticHeader from '../components/PoeticHeader.vue'
import UserAvatar from '../components/UserAvatar.vue'
import { useToast } from '../composables/useToast'
import { useLexiconStore } from '../stores/lexicon'

const { lexicon } = useLexiconStore()
const { showToast } = useToast()
const usersQuote = computed(() => lexicon.users.quote.replace(/\\n/g, ' '))
const users = ref<AdminUser[]>([])
const loading = ref(true)
const currentPage = ref(0)
const totalUsers = ref(0)
const totalPages = ref(0)
const pageSize = 50
let usersRequestId = 0

const activeTab = ref<'all' | 'SUPER_ADMIN' | 'ADMIN' | 'USER'>('all')

const showCreateForm = ref(false)
const creatingUser = ref(false)

const resetUserId = ref<number | null>(null)
const resetNewPassword = ref('')
const resettingPassword = ref(false)

const deleteUserId = ref<number | null>(null)
const pendingRoleChange = ref<{ userId: number; role: string } | null>(null)

const searchQuery = ref('')

const selectedUserIds = ref<Set<number>>(new Set())
const showBatchDeleteConfirm = ref(false)
const batchDeleting = ref(false)

const canManageRoles = computed(() => isSuperAdmin())
const selectableUsers = computed(() => filteredUsers.value.filter(u => !isProtected(u)))
const isAllSelected = computed(
  () => selectableUsers.value.length > 0 && selectableUsers.value.every(u => selectedUserIds.value.has(u.id)),
)

const roleConfig: Record<string, { label: string }> = {
  SUPER_ADMIN: { label: '超级管理员' },
  ADMIN: { label: '管理员' },
  USER: { label: '普通成员' },
}

function roleTagVariant(role: string): 'accent' | 'info' | 'neutral' {
  const r = (role || '').toUpperCase()
  if (r === 'SUPER_ADMIN') return 'neutral'
  if (r === 'ADMIN') return 'info'
  return 'neutral'
}

const roleOptions = [
  { value: 'USER', label: '普通成员' },
  { value: 'ADMIN', label: '管理员' },
]

type CreateUserPayload = {
  username: string
  password: string
  nickname?: string
  role: 'ADMIN' | 'USER'
}

const filteredUsers = computed(() => users.value)
const showPasswordPlain = ref(false)
const canConfirmResetPassword = computed(
  () => resetUserId.value !== null && resetNewPassword.value.trim().length >= 6 && !resettingPassword.value,
)

function generateRandomPassword() {
  const chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!@#$'
  let pwd = 'Gy'
  for (let i = 0; i < 8; i++) {
    pwd += chars.charAt(Math.floor(Math.random() * chars.length))
  }
  resetNewPassword.value = pwd
  showPasswordPlain.value = true
}

const displayedUsers = computed(() => filteredUsers.value)

async function loadUsers(page = 0) {
  const requestId = ++usersRequestId
  loading.value = true
  selectedUserIds.value = new Set()
  try {
    const result = await adminListUsers(
      page,
      pageSize,
      searchQuery.value.trim(),
      activeTab.value === 'all' ? '' : activeTab.value,
    )
    if (requestId !== usersRequestId) return
    users.value = result.items
    currentPage.value = result.page
    totalUsers.value = result.total
    totalPages.value = result.totalPages
  } catch {
    if (requestId !== usersRequestId) return
    users.value = []
    totalUsers.value = 0
    totalPages.value = 0
  } finally {
    if (requestId === usersRequestId) loading.value = false
  }
}

function changeTab(tab: typeof activeTab.value) {
  activeTab.value = tab
}

function goToPage(page: number) {
  if (page >= 0 && page < totalPages.value && !loading.value) {
    loadUsers(page)
  }
}

watch([searchQuery, activeTab], () => {
  loadUsers(0)
})

onMounted(() => {
  loadUsers()
})

async function handleCreate(payload: CreateUserPayload) {
  if (creatingUser.value) return
  if (!payload.username || !payload.password) {
    showToast('请填写用户名和初始密码', 'error')
    return
  }
  creatingUser.value = true
  try {
    await adminCreateUser(payload.username, payload.password, payload.nickname, payload.role)
    showCreateForm.value = false
    showToast('账号创建成功', 'success')
    await loadUsers()
  } catch (error) {
    showToast(getUserErrorMessage(error, '创建账号失败'), 'error')
  } finally {
    creatingUser.value = false
  }
}

async function handleDelete(id: number) {
  try {
    await adminDeleteUser(id)
    deleteUserId.value = null
    showToast('账号已删除', 'success')
    await loadUsers()
  } catch (error) {
    showToast(getUserErrorMessage(error, '删除失败'), 'error')
  }
}

function openResetPasswordDialog(userId: number) {
  resetUserId.value = userId
  resetNewPassword.value = ''
  showPasswordPlain.value = false
}

function closeResetPasswordDialog() {
  if (resettingPassword.value) return
  resetUserId.value = null
  resetNewPassword.value = ''
  showPasswordPlain.value = false
}

async function handleResetPassword() {
  if (!canConfirmResetPassword.value || resetUserId.value === null) return
  resettingPassword.value = true
  try {
    await adminResetPassword(resetUserId.value, resetNewPassword.value.trim())
    resetUserId.value = null
    resetNewPassword.value = ''
    showPasswordPlain.value = false
    showToast('密码已重置', 'success')
  } catch (error) {
    showToast(getUserErrorMessage(error, '重置密码失败'), 'error')
  } finally {
    resettingPassword.value = false
  }
}

function requestRoleChange(userId: number, newRoleVal: string) {
  pendingRoleChange.value = { userId, role: newRoleVal }
}

async function confirmRoleChange() {
  if (!pendingRoleChange.value) return
  const { userId, role } = pendingRoleChange.value
  pendingRoleChange.value = null
  await handleRoleChange(userId, role)
}

function cancelRoleChange() {
  pendingRoleChange.value = null
}

async function handleRoleChange(userId: number, newRoleVal: string) {
  try {
    await adminChangeRole(userId, newRoleVal)
    await loadUsers()
    showToast('角色已更新', 'success')
  } catch (error) {
    showToast(getUserErrorMessage(error, '角色修改失败'), 'error')
  }
}

function toggleSelectAll() {
  if (isAllSelected.value) {
    selectedUserIds.value = new Set()
  } else {
    selectedUserIds.value = new Set(selectableUsers.value.map(u => u.id))
  }
}

function toggleSelectUser(id: number) {
  const next = new Set(selectedUserIds.value)
  if (next.has(id)) {
    next.delete(id)
  } else {
    next.add(id)
  }
  selectedUserIds.value = next
}

async function handleBatchDelete() {
  const ids = [...selectedUserIds.value]
  if (ids.length === 0) return
  showBatchDeleteConfirm.value = false
  batchDeleting.value = true
  try {
    await adminBatchDeleteUsers(ids)
    selectedUserIds.value = new Set()
    await loadUsers()
    showToast('批量删除完成', 'success')
  } catch (error) {
    showToast(getUserErrorMessage(error, '批量删除失败'), 'error')
  } finally {
    batchDeleting.value = false
  }
}

function isProtected(user: AdminUser): boolean {
  return user.role === 'SUPER_ADMIN'
}

function formatDate(dateStr: string) {
  const d = new Date(dateStr)
  return d.toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' })
}
</script>

<template>
  <div class="w-full">
    <PoeticHeader
      :eyebrow="lexicon.users.headerEyebrow"
      :title="lexicon.users.headerTitle"
      :description="usersQuote"
    >
      <template #extra>
        <BaseButton variant="primary" @click="showCreateForm = true">
          <Plus class="size-4" />
          新增成员
        </BaseButton>
      </template>
    </PoeticHeader>

    <!-- 统一工具栏：左侧细边搜索框 + 右侧分段筛选 Tabs -->
    <div class="mb-4 flex flex-col justify-between gap-3 md:flex-row md:items-center">
      <div class="relative flex h-9 w-full items-center gap-2 rounded-md border border-input bg-card px-3 transition-colors hover:border-ring/50 focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/15 md:max-w-sm">
        <Search class="size-4 shrink-0 text-muted-foreground" />
        <input
          v-model="searchQuery"
          data-plain
          type="text"
          class="search-input h-full w-full min-w-0 border-0 bg-transparent p-0 text-sm text-foreground outline-none placeholder:text-muted-foreground focus:border-0 focus:shadow-none"
          placeholder="搜索用户名、昵称或编号..."
        />
        <button
          v-if="searchQuery"
          type="button"
          class="flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-sm text-muted-foreground hover:bg-accent hover:text-foreground"
          title="清空搜索"
          @click="searchQuery = ''"
        >
          <X class="size-3.5" />
        </button>
      </div>

      <div class="inline-flex h-9 w-fit flex-wrap items-center rounded-lg bg-muted p-0.5">
        <button
          v-for="tab in (['all', 'SUPER_ADMIN', 'ADMIN', 'USER'] as const)"
          :key="tab"
          type="button"
          :class="cn(
            'glass-tab inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md border-0 px-2.5 text-xs font-medium transition-colors',
            activeTab === tab
              ? 'is-active bg-background font-semibold text-foreground shadow-xs'
              : 'bg-transparent text-muted-foreground hover:text-foreground',
          )"
          @click="changeTab(tab)"
        >
          <span>{{ tab === 'all' ? '全部账号' : roleConfig[tab].label }}</span>
          <span
            v-if="activeTab === tab && !loading"
            class="font-mono text-[11px] tabular-nums text-muted-foreground"
          >
            {{ totalUsers }}
          </span>
        </button>
      </div>
    </div>

    <!-- 搜索结果提示条 -->
    <div v-if="searchQuery" class="mb-3 flex items-center justify-between rounded-md border border-border bg-muted/50 px-3.5 py-2 text-xs text-muted-foreground">
      <span>检索已匹配 <strong class="font-semibold text-foreground">{{ displayedUsers.length }}</strong> 位成员</span>
      <Button variant="link" size="sm" class="h-auto p-0 text-xs" @click="searchQuery = ''">清空搜索条件</Button>
    </div>

    <!-- 批量操作栏 -->
    <Transition name="fade">
      <div
        v-if="selectedUserIds.size > 0"
        class="mb-4 flex items-center justify-between gap-3 rounded-lg border border-border bg-card px-4 py-2.5 shadow-2xs"
      >
        <span class="text-sm font-medium text-foreground">已选择 {{ selectedUserIds.size }} 人</span>
        <div class="flex items-center gap-2">
          <BaseButton variant="danger" size="sm" :disabled="batchDeleting" @click="showBatchDeleteConfirm = true">
            <Trash2 class="size-3.5" />
            {{ batchDeleting ? '删除中...' : '批量删除' }}
          </BaseButton>
          <BaseButton variant="ghost" size="sm" @click="selectedUserIds = new Set()">取消选择</BaseButton>
        </div>
      </div>
    </Transition>

    <!-- 加载态 -->
    <div v-if="loading" class="flex items-center justify-center gap-2.5 py-20 text-sm text-muted-foreground">
      <Loader2 class="size-5 animate-spin text-primary" />
      <span>加载成员列表中...</span>
    </div>

    <!-- 标准 shadcn-vue Data Table -->
    <Card v-else-if="displayedUsers.length > 0" class="gap-0 overflow-hidden py-0">
      <Table>
        <TableHeader class="bg-muted/50">
          <TableRow class="hover:bg-transparent">
            <TableHead class="w-11 px-4">
              <input type="checkbox" :checked="isAllSelected" class="size-4 accent-primary" @change="toggleSelectAll" />
            </TableHead>
            <TableHead class="w-24">编号</TableHead>
            <TableHead>成员</TableHead>
            <TableHead class="w-40">角色</TableHead>
            <TableHead class="w-36">加入日期</TableHead>
            <TableHead class="w-28 pr-4 text-right">操作</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow
            v-for="user in displayedUsers"
            :key="user.id"
            :data-state="selectedUserIds.has(user.id) ? 'selected' : undefined"
          >
            <TableCell class="px-4" @click.stop>
              <input
                type="checkbox"
                :checked="selectedUserIds.has(user.id)"
                :disabled="isProtected(user)"
                class="size-4 accent-primary disabled:opacity-40"
                @change="toggleSelectUser(user.id)"
              />
            </TableCell>
            <TableCell class="font-mono text-xs tabular-nums text-muted-foreground">
              {{ String(user.id).padStart(4, '0') }}
            </TableCell>
            <TableCell>
              <div class="flex items-center gap-3">
                <UserAvatar
                  :src="user.avatarUrl"
                  :name="user.nickname || user.username"
                  :seed="user.username"
                  size="md"
                />
                <div class="min-w-0">
                  <div class="flex items-center gap-1.5 text-sm font-medium text-foreground">
                    <span class="truncate">{{ user.username }}</span>
                    <Lock v-if="isProtected(user)" class="size-3.5 shrink-0 text-muted-foreground" />
                  </div>
                  <div class="truncate text-xs text-muted-foreground">{{ user.nickname || '未设置昵称' }}</div>
                </div>
              </div>
            </TableCell>
            <TableCell>
              <AppSelect
                v-if="canManageRoles && !isProtected(user)"
                :modelValue="user.role"
                :options="roleOptions"
                variant="compact"
                class="role-select w-28"
                :class="user.role.toLowerCase()"
                @change="(role: string) => { if (role !== user.role) requestRoleChange(user.id, role) }"
              />
              <BaseTag v-else size="md" :variant="roleTagVariant(user.role)">
                {{ roleConfig[user.role]?.label || user.role }}
              </BaseTag>
            </TableCell>
            <TableCell class="font-mono text-xs tabular-nums text-muted-foreground">
              {{ formatDate(user.createdAt) }}
            </TableCell>
            <TableCell class="pr-4 text-right">
              <div class="inline-flex items-center justify-end gap-1">
                <Button
                  variant="ghost"
                  size="icon-sm"
                  class="icon-btn reset size-8"
                  title="重置密码"
                  aria-label="重置密码"
                  @click="openResetPasswordDialog(user.id)"
                >
                  <RotateCcw class="size-3.5" />
                </Button>
                <Button
                  v-if="!isProtected(user)"
                  variant="ghost"
                  size="icon-sm"
                  class="icon-btn danger size-8 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                  title="删除成员"
                  aria-label="删除成员"
                  @click="deleteUserId = user.id"
                >
                  <Trash2 class="size-3.5" />
                </Button>
              </div>
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </Card>

    <!-- 分页 -->
    <div v-if="!loading && totalPages > 1" class="mt-4 flex items-center justify-between text-xs text-muted-foreground">
      <span>共 {{ totalUsers }} 位成员</span>
      <div class="flex items-center gap-2">
        <BaseButton variant="secondary" size="sm" :disabled="currentPage === 0" @click="goToPage(currentPage - 1)">
          上一页
        </BaseButton>
        <span class="px-2">第 {{ currentPage + 1 }} / {{ totalPages }} 页</span>
        <BaseButton variant="secondary" size="sm" :disabled="currentPage >= totalPages - 1" @click="goToPage(currentPage + 1)">
          下一页
        </BaseButton>
      </div>
    </div>

    <!-- 空状态 -->
    <BaseEmptyState
      v-if="!loading && displayedUsers.length === 0"
      icon="search"
      size="lg"
      dashed
      :title="searchQuery ? '未找到匹配账号' : '暂无此类账号'"
      :description="searchQuery ? '尝试其他用户名、昵称或编号' : '该角色下还没有成员账号'"
    >
      <BaseButton v-if="searchQuery" variant="secondary" size="sm" @click="searchQuery = ''">
        清空搜索条件
      </BaseButton>
    </BaseEmptyState>

    <!-- 新增成员对话框 -->
    <BaseDialog
      :visible="showCreateForm"
      title="新增成员账号"
      maxWidth="640px"
      @update:visible="(v: boolean) => { showCreateForm = v }"
    >
      <AdminUserCreateForm
        v-if="showCreateForm"
        :creating="creatingUser"
        @submit="handleCreate"
        @cancel="showCreateForm = false"
      />
    </BaseDialog>

    <!-- 重置密码对话框 -->
    <BaseDialog
      :visible="resetUserId !== null"
      title="重置登录密码"
      maxWidth="440px"
      @update:visible="(v: boolean) => { if (!v) closeResetPasswordDialog() }"
    >
      <div class="flex flex-col gap-3">
        <div class="flex items-center justify-between gap-2">
          <Label for="reset-user-pwd">为该成员设置新密码</Label>
          <Button type="button" variant="ghost" size="sm" class="h-7 gap-1 px-2 text-xs text-foreground" @click="generateRandomPassword">
            <Sparkles class="size-3.5" />
            随机生成强密码
          </Button>
        </div>
        <div class="relative">
          <Input
            id="reset-user-pwd"
            v-model="resetNewPassword"
            :type="showPasswordPlain ? 'text' : 'password'"
            placeholder="输入新密码（至少 6 位）"
            class="pr-10"
            @keyup.enter="handleResetPassword"
          />
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            class="absolute top-1/2 right-1 -translate-y-1/2 size-7"
            :title="showPasswordPlain ? '隐藏明文' : '显示明文'"
            :aria-label="showPasswordPlain ? '隐藏明文' : '显示明文'"
            @click="showPasswordPlain = !showPasswordPlain"
          >
            <EyeOff v-if="showPasswordPlain" class="size-3.5" />
            <Eye v-else class="size-3.5" />
          </Button>
        </div>
        <p class="m-0 flex items-center gap-1.5 text-xs text-muted-foreground">
          <KeyRound class="size-3.5 shrink-0" />
          重置后该账号需使用新密码登录，旧会话将自动失效。
        </p>
      </div>
      <template #footer>
        <BaseButton variant="ghost" :disabled="resettingPassword" @click="closeResetPasswordDialog">取消</BaseButton>
        <BaseButton variant="primary" :disabled="!canConfirmResetPassword" @click="handleResetPassword">
          {{ resettingPassword ? '重置中...' : '确认重置' }}
        </BaseButton>
      </template>
    </BaseDialog>

    <ConfirmDialog
      :modelValue="pendingRoleChange !== null"
      title="确认调整系统角色"
      message="此操作会立即改变该账号的后台权限范围。请确认这是预期的角色变更。"
      confirmLabel="确认调整"
      tone="warning"
      @confirm="confirmRoleChange"
      @cancel="cancelRoleChange"
      @update:model-value="(v: boolean) => { if (!v) cancelRoleChange() }"
    />

    <ConfirmDialog
      :modelValue="showBatchDeleteConfirm"
      title="确认批量删除"
      :message="`将永久移除已选的 ${selectedUserIds.size} 个账号访问权限，该操作不可撤销。`"
      :confirmLabel="`确认删除 ${selectedUserIds.size} 个账号`"
      cancelLabel="保留"
      tone="danger"
      @confirm="handleBatchDelete"
      @cancel="showBatchDeleteConfirm = false"
      @update:model-value="(v: boolean) => { showBatchDeleteConfirm = v }"
    />

    <ConfirmDialog
      :modelValue="deleteUserId !== null"
      title="确认删除成员"
      message="删除后该账号将永久无法登录，但不会影响已创建的族谱数据。"
      confirmLabel="确认删除"
      tone="danger"
      @confirm="deleteUserId !== null && handleDelete(deleteUserId)"
      @cancel="deleteUserId = null"
      @update:model-value="(v: boolean) => { if (!v) deleteUserId = null }"
    />
  </div>
</template>
