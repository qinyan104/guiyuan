<script setup lang="ts">
import { ArrowRight, Database, Download, Lock, Upload, User } from 'lucide-vue-next'
import { computed, onMounted, ref } from 'vue'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'
import { adminRestoreDatabase, downloadBackup } from '../api/admin'
import { getRole, getUsername, isSuperAdmin } from '../api/auth'
import { isDesktopMode } from '../api/desktopMode'
import { getUserErrorMessage } from '../api/http'
import {
  changeNickname,
  changePassword,
  getMyAccount,
  getMyProfile,
  updateMyProfileName,
  uploadAvatar,
} from '../api/profile'
import BaseButton from './BaseButton.vue'
import BaseTag from './BaseTag.vue'
import ConfirmDialog from './ConfirmDialog.vue'
import FeedbackStrip from './FeedbackStrip.vue'
import UserAvatar from './UserAvatar.vue'
import { useFeedback } from '../composables/useFeedback'
import { useUiStore } from '../stores/ui'

const emit = defineEmits<{
  (event: 'navigate'): void
}>()

const feedback = useFeedback()
const uiStore = useUiStore()

type SettingsTabId = 'profile' | 'security' | 'system'
const activeTab = ref<SettingsTabId>(isDesktopMode() ? 'system' : 'profile')

const tabs = computed(() => {
  if (isDesktopMode()) {
    return [{ id: 'system' as SettingsTabId, label: '本地备份与还原', icon: Database }]
  }
  const list: { id: SettingsTabId; label: string; icon: typeof User }[] = [
    { id: 'profile', label: '个人资料', icon: User },
    { id: 'security', label: '登录密码', icon: Lock },
  ]
  if (isSuperAdmin()) {
    list.push({ id: 'system', label: '数据维护', icon: Database })
  }
  return list
})

// ── Avatar & Profile ──
const avatarUrl = ref('')
const avatarUploading = ref(false)
const fileInputRef = ref<HTMLInputElement | null>(null)
const currentUsername = ref(getUsername() ?? '')
const currentRole = ref(getRole() ?? '')
const hasClaimedProfile = ref(false)
const claimedPublicationTitle = ref('')
const profileNameDraft = ref('')
const originalProfileName = ref('')

onMounted(async () => {
  if (isDesktopMode()) return

  try {
    const account = await getMyAccount()
    if (account.avatarUrl) {
      avatarUrl.value = account.avatarUrl
      uiStore.setCurrentAvatarUrl(account.avatarUrl)
    }
    profileNameDraft.value = account.nickname?.trim() || currentUsername.value
  } catch {
    profileNameDraft.value = currentUsername.value
  }

  try {
    const profile = await getMyProfile()
    hasClaimedProfile.value = true
    claimedPublicationTitle.value = profile.publication?.title ?? ''
    originalProfileName.value = profile.person?.name ?? ''
    profileNameDraft.value = originalProfileName.value
    if (!avatarUrl.value && profile.person?.avatarUrl) {
      avatarUrl.value = profile.person.avatarUrl
    }
  } catch {
    hasClaimedProfile.value = false
  }
})

const avatarTimestamp = ref(0)

async function handleAvatarUpload(event: Event) {
  const input = event.target as HTMLInputElement
  if (!input.files?.length) return
  const file = input.files[0]
  if (!file.type.startsWith('image/')) {
    feedback.errorMessage.value = '仅支持图片文件'
    return
  }
  if (file.size > 5 * 1024 * 1024) {
    feedback.errorMessage.value = '图片大小不能超过 5MB'
    return
  }
  avatarUploading.value = true
  try {
    const url = await uploadAvatar(file)
    avatarUrl.value = url
    avatarTimestamp.value = Date.now()
    uiStore.setCurrentAvatarUrl(url, avatarTimestamp.value)
    feedback.statusMessage.value = '头像已更新'
  } catch (err: unknown) {
    feedback.errorMessage.value = getUserErrorMessage(err, '头像上传失败')
  } finally {
    avatarUploading.value = false
    input.value = ''
  }
}

const avatarName = computed(
  () => profileNameDraft.value.trim() || originalProfileName.value.trim() || currentUsername.value,
)
const avatarSrc = computed(() =>
  avatarUrl.value ? avatarUrl.value + (avatarTimestamp.value ? '?t=' + avatarTimestamp.value : '') : '',
)
const roleLabel = computed(() => {
  if (currentRole.value === 'SUPER_ADMIN') return '超级管理员'
  if (currentRole.value === 'ADMIN') return '管理员'
  return '普通成员'
})

// ── Name ──
const nameMsg = ref('')
const nameError = ref(false)
const nameLoading = ref(false)

async function handleChangeName() {
  nameMsg.value = ''
  nameError.value = false
  const nextName = profileNameDraft.value.trim()
  if (!nextName) {
    nameMsg.value = hasClaimedProfile.value ? '姓名不能为空' : '昵称不能为空'
    nameError.value = true
    return
  }
  if (hasClaimedProfile.value && nextName === originalProfileName.value) {
    nameMsg.value = '姓名未修改'
    return
  }
  nameLoading.value = true
  try {
    if (hasClaimedProfile.value) {
      await updateMyProfileName(nextName)
      originalProfileName.value = nextName
    } else {
      await changeNickname(nextName)
    }
    nameMsg.value = '已保存'
  } catch (err: unknown) {
    nameError.value = true
    nameMsg.value = getUserErrorMessage(err, '提交失败')
  } finally {
    nameLoading.value = false
  }
}

// ── Password ──
const oldPassword = ref('')
const newPassword = ref('')
const confirmPassword = ref('')
const passwordMsg = ref('')
const passwordError = ref('')
const passwordLoading = ref(false)

async function handleChangePassword() {
  passwordMsg.value = ''
  passwordError.value = ''
  if (!oldPassword.value.trim()) {
    passwordError.value = '请输入当前密码'
    return
  }
  if (newPassword.value.length < 8) {
    passwordError.value = '新密码至少8个字符'
    return
  }
  if (!/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).+$/.test(newPassword.value)) {
    passwordError.value = '新密码须包含大小写字母和数字'
    return
  }
  if (newPassword.value !== confirmPassword.value) {
    passwordError.value = '两次输入不一致'
    return
  }
  passwordLoading.value = true
  try {
    await changePassword(oldPassword.value, newPassword.value)
    passwordMsg.value = '密码已更新'
    oldPassword.value = ''
    newPassword.value = ''
    confirmPassword.value = ''
  } catch (err: unknown) {
    passwordError.value = getUserErrorMessage(err, '修改失败')
  } finally {
    passwordLoading.value = false
  }
}

// ── Admin Backup & Restore ──
const backupLoading = ref(false)
const backupError = ref('')
const restoreInputRef = ref<HTMLInputElement | null>(null)
const restoreFile = ref<File | null>(null)
const restorePending = ref(false)
const showRestoreConfirm = ref(false)

async function handleBackup() {
  backupError.value = ''
  backupLoading.value = true
  try {
    await downloadBackup()
    feedback.statusMessage.value = isDesktopMode()
      ? '完整备份文件已开始下载（含数据库与全部照片）'
      : '数据库 SQL 文件已开始下载（不含照片）'
  } catch (err: unknown) {
    backupError.value = getUserErrorMessage(err, '下载备份失败')
  } finally {
    backupLoading.value = false
  }
}

function onFileSelected(e: Event) {
  const t = e.target as HTMLInputElement
  if (t.files?.length) restoreFile.value = t.files[0]
}

async function handleRestore() {
  if (!restoreFile.value) return
  restorePending.value = true
  try {
    const msg = await adminRestoreDatabase(restoreFile.value)
    feedback.statusMessage.value = msg
    window.location.reload()
  } catch (e: unknown) {
    feedback.errorMessage.value = isDesktopMode()
      ? `${getUserErrorMessage(e, '备份还原失败')}。原有数据未被改动。`
      : `${getUserErrorMessage(e, '数据库还原失败')}。导入失败时数据库也可能已被部分改动，请勿继续写入，先检查数据。`
  } finally {
    restorePending.value = false
  }
}
</script>

<template>
  <div class="flex flex-col gap-4">
    <FeedbackStrip :errorMessage="feedback.errorMessage.value" :statusMessage="feedback.statusMessage.value" @dismiss="feedback.dismiss" />

    <!-- 顶部精简分段切换 -->
    <div
      class="grid rounded-md border border-border bg-muted/60 p-0.5"
      :class="tabs.length === 3 ? 'grid-cols-3' : tabs.length === 1 ? 'grid-cols-1' : 'grid-cols-2'"
      role="tablist"
      aria-label="账户设置分类"
    >
      <button
        v-for="tab in tabs"
        :key="tab.id"
        type="button"
        role="tab"
        :aria-selected="activeTab === tab.id"
        :class="cn(
          'inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-sm px-2 text-xs font-medium transition-colors',
          activeTab === tab.id
            ? 'bg-card text-foreground shadow-2xs'
            : 'text-muted-foreground hover:text-foreground',
        )"
        @click="activeTab = tab.id"
      >
        <component :is="tab.icon" class="size-3.5" />
        <span>{{ tab.label }}</span>
      </button>
    </div>

    <!-- 1. 个人资料 -->
    <div v-show="activeTab === 'profile'" class="flex flex-col gap-4">
      <!-- 头像与身份行 -->
      <div class="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/25 px-3.5 py-3">
        <div class="flex min-w-0 items-center gap-3">
          <UserAvatar :src="avatarSrc" :name="avatarName" :seed="currentUsername" size="md" />
          <div class="min-w-0">
            <div class="flex items-center gap-2">
              <span class="truncate text-sm font-semibold text-foreground">{{ currentUsername || '未命名用户' }}</span>
              <BaseTag size="sm" pill outlined>{{ roleLabel }}</BaseTag>
            </div>
            <p class="mt-0.5 mb-0 text-xs text-muted-foreground">登录账号固定不可更改</p>
          </div>
        </div>
        <input ref="fileInputRef" type="file" accept="image/*" hidden @change="handleAvatarUpload" />
        <Button type="button" variant="outline" size="sm" :disabled="avatarUploading" @click="fileInputRef?.click()">
          {{ avatarUploading ? '上传中...' : '换头像' }}
        </Button>
      </div>

      <!-- 昵称 / 姓名 -->
      <div class="flex flex-col gap-1.5">
        <Label for="settings-profile-name" class="text-xs font-medium text-foreground">
          {{ hasClaimedProfile ? '人物姓名' : '账号昵称' }}
        </Label>
        <div class="flex items-center gap-2">
          <Input
            id="settings-profile-name"
            v-model="profileNameDraft"
            type="text"
            class="flex-1"
            :placeholder="hasClaimedProfile ? '请输入族谱中的姓名' : '请输入显示昵称'"
            @keyup.enter="handleChangeName"
          />
          <BaseButton
            variant="primary"
            size="sm"
            :disabled="nameLoading || !profileNameDraft.trim() || (hasClaimedProfile && profileNameDraft.trim() === originalProfileName)"
            @click="handleChangeName"
          >
            {{ nameLoading ? '保存中...' : hasClaimedProfile ? '保存姓名' : '保存昵称' }}
          </BaseButton>
        </div>
        <p v-if="nameMsg" class="m-0 text-xs" :class="nameError ? 'text-destructive-strong' : 'text-success-strong'">{{ nameMsg }}</p>
      </div>

      <!-- 关联人物状态 -->
      <div class="flex items-center justify-between gap-3 border-t border-border pt-3.5 text-xs">
        <div class="min-w-0">
          <span class="font-medium text-foreground">关联族谱人物</span>
          <p class="mt-0.5 mb-0 truncate text-muted-foreground">
            <template v-if="hasClaimedProfile">
              已关联：{{ originalProfileName }}
              <span v-if="claimedPublicationTitle">（{{ claimedPublicationTitle }}）</span>
            </template>
            <template v-else>未认领 · 关联后头像和姓名同步至族谱节点</template>
          </p>
        </div>
        <BaseButton v-if="hasClaimedProfile" variant="secondary" size="sm" to="/dashboard/profile/edit" @click="emit('navigate')">
          编辑档案
        </BaseButton>
        <router-link
          v-else
          to="/dashboard/publications"
          class="inline-flex shrink-0 items-center gap-1 font-medium text-foreground no-underline hover:underline"
          @click="emit('navigate')"
        >
          去认领
          <ArrowRight class="size-3.5" />
        </router-link>
      </div>
    </div>

    <!-- 2. 登录密码 -->
    <div v-show="activeTab === 'security'" class="flex flex-col gap-3.5">
      <div class="flex flex-col gap-1.5">
        <Label for="settings-old-pwd" class="text-xs font-medium text-foreground">当前密码</Label>
        <Input id="settings-old-pwd" v-model="oldPassword" type="password" placeholder="输入当前登录密码" />
      </div>

      <div class="flex flex-col gap-1.5">
        <Label for="settings-new-pwd" class="text-xs font-medium text-foreground">新密码</Label>
        <Input id="settings-new-pwd" v-model="newPassword" type="password" placeholder="至少 8 位，须含大小写字母与数字" />
      </div>

      <div class="flex flex-col gap-1.5">
        <Label for="settings-confirm-pwd" class="text-xs font-medium text-foreground">确认新密码</Label>
        <Input
          id="settings-confirm-pwd"
          v-model="confirmPassword"
          type="password"
          placeholder="再次输入新密码"
          @keyup.enter="handleChangePassword"
        />
      </div>

      <div class="flex items-center justify-between gap-3 border-t border-border pt-3.5">
        <p
          class="m-0 text-xs"
          :class="passwordError ? 'text-destructive-strong' : passwordMsg ? 'text-success-strong' : 'text-muted-foreground'"
        >
          {{ passwordError || passwordMsg || '至少 8 位，包含大小写字母和数字' }}
        </p>
        <BaseButton variant="primary" size="sm" :disabled="passwordLoading" @click="handleChangePassword">
          {{ passwordLoading ? '更新中...' : '更新密码' }}
        </BaseButton>
      </div>
    </div>

    <!-- 3. 数据维护（超管或桌面离线模式） -->
    <div v-if="isSuperAdmin() || isDesktopMode()" v-show="activeTab === 'system'" class="flex flex-col gap-4">
      <!-- 备份导出 -->
      <div class="flex items-center justify-between gap-3 rounded-lg border border-border px-3.5 py-3">
        <div class="min-w-0">
          <div class="text-sm font-medium text-foreground">
            {{ isDesktopMode() ? '完整备份' : '数据库 SQL 导出' }}
          </div>
          <p class="mt-0.5 mb-0 text-xs" :class="backupError ? 'text-destructive' : 'text-muted-foreground'">
            {{
              backupError ||
                (isDesktopMode()
                  ? '导出数据库与全部照片的完整备份（.gybackup），换电脑也能完整还原。'
                  : '导出完整数据库 SQL 归档文件。不含照片；完整备份还需备份上传文件卷。')
            }}
          </p>
        </div>
        <BaseButton variant="secondary" size="sm" :disabled="backupLoading" @click="handleBackup">
          <Download class="size-3.5" />
          {{ backupLoading ? '生成中...' : isDesktopMode() ? '下载完整备份' : '下载数据库 SQL' }}
        </BaseButton>
      </div>

      <!-- 备份还原 -->
      <div class="flex flex-col gap-3 rounded-lg border border-destructive/30 bg-destructive/5 px-3.5 py-3">
        <div>
          <div class="text-sm font-medium text-destructive">
            {{ isDesktopMode() ? '还原备份' : '数据库还原' }}
          </div>
          <p class="mt-0.5 mb-0 text-xs text-muted-foreground">
            {{
              isDesktopMode()
                ? '上传 .gybackup 完整备份（含照片）或旧 .sql 文件将覆盖当前本地数据，此操作不可撤销；还原失败时原有数据不会被改动。'
                : '上传 `.sql` 文件将覆盖当前数据库，此操作不可撤销。导入失败时数据库也可能已被部分改动，请勿继续写入，先检查数据。'
            }}
          </p>
        </div>
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex min-w-0 items-center gap-2">
            <input
              ref="restoreInputRef"
              type="file"
              :accept="isDesktopMode() ? '.gybackup,.json,.sql' : '.sql'"
              hidden
              @change="onFileSelected"
            />
            <Button type="button" variant="outline" size="sm" @click="restoreInputRef?.click()">
              <Upload class="size-3.5" />
              选择文件
            </Button>
            <span class="max-w-[180px] truncate font-mono text-xs text-muted-foreground">
              {{ restoreFile ? restoreFile.name : isDesktopMode() ? '未选择 .gybackup / .sql 文件' : '未选择 .sql 文件' }}
            </span>
          </div>
          <BaseButton
            variant="danger"
            size="sm"
            :disabled="!restoreFile || restorePending"
            @click="showRestoreConfirm = true"
          >
            {{ restorePending ? '还原中...' : isDesktopMode() ? '还原备份' : '还原数据库' }}
          </BaseButton>
        </div>
      </div>
    </div>

    <ConfirmDialog
      :modelValue="showRestoreConfirm"
      :title="isDesktopMode() ? '确认还原备份' : '确认还原数据库'"
      :message="
        isDesktopMode()
          ? '还原将全量覆盖当前本地数据（含照片），此操作不可逆。还原失败时原有数据不会被改动。确认继续吗？'
          : '还原将全量覆盖当前数据库内容，此操作不可逆。若导入中途失败，数据库也可能已被部分改动，失败后不要继续写入，请先检查数据。确认继续吗？'
      "
      confirmLabel="确认还原"
      tone="danger"
      @confirm="showRestoreConfirm = false; handleRestore()"
      @cancel="showRestoreConfirm = false"
      @update:model-value="(v: boolean) => { if (!v) showRestoreConfirm = false }"
    />
  </div>
</template>
