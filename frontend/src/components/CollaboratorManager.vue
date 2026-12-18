<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue'
import { AlertCircle, X } from 'lucide-vue-next'
import ConfirmDialog from './ConfirmDialog.vue'
import CollaboratorInvitePanel from './CollaboratorInvitePanel.vue'
import CollaboratorList from './CollaboratorList.vue'
import PersonClaimManager from './PersonClaimManager.vue'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { useCollaborators } from '../features/collaboration/useCollaborators'

const props = defineProps<{
  publicationId: number
}>()

const {
  records,
  loading,
  error,
  searchQuery,
  searchResults,
  selectedUser,
  newRole,
  searching,
  adding,
  pendingRemovalUserId,
  pendingRoleChange,
  load,
  handleSearchInput,
  selectUser,
  clearSelectedUser,
  handleAdd,
  requestInlineRoleChange,
  confirmRoleChange,
  cancelRoleChange,
  handleProfileChange,
  handleRemove,
  confirmRemove,
  cancelRemove,
  dispose,
} = useCollaborators(props.publicationId)

onMounted(() => {
  load()
})

onUnmounted(() => {
  dispose()
})
</script>

<template>
  <div class="flex flex-col gap-6">
    <!-- Error strip -->
    <Alert v-if="error" variant="destructive" class="flex items-center justify-between gap-2 rounded-lg">
      <div class="flex items-center gap-2">
        <AlertCircle class="size-4 shrink-0" />
        <AlertDescription>{{ error }}</AlertDescription>
      </div>
      <button
        type="button"
        class="inline-flex size-6 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-current transition-colors hover:bg-destructive/10"
        aria-label="关闭错误提示"
        @click="error = null"
      >
        <X class="size-3.5" />
      </button>
    </Alert>

    <CollaboratorInvitePanel
      v-model:searchQuery="searchQuery"
      v-model:newRole="newRole"
      :searchResults="searchResults"
      :selectedUser="selectedUser"
      :searching="searching"
      :adding="adding"
      @search-input="handleSearchInput"
      @select-user="selectUser"
      @clear-selected-user="clearSelectedUser"
      @close-results="searchResults = []"
      @add="handleAdd"
    />

    <CollaboratorList
      :records="records"
      :loading="loading"
      @role-change="requestInlineRoleChange"
      @profile-change="handleProfileChange"
      @remove="handleRemove"
    />

    <PersonClaimManager :publicationId="publicationId" />

    <!-- Confirm remove dialog -->
    <ConfirmDialog
      :modelValue="pendingRemovalUserId !== null"
      :title="pendingRemovalUserId ? `移除 ${pendingRemovalUserId.name}` : ''"
      :message="`确定将 ${pendingRemovalUserId?.name ?? ''} 从协作者中移除？此操作不会删除该用户的平台账号。`"
      confirmLabel="确认移除"
      tone="danger"
      @confirm="confirmRemove"
      @cancel="cancelRemove"
      @update:model-value="(v: boolean) => { if (!v) cancelRemove() }"
    />

    <!-- Confirm role change dialog -->
    <ConfirmDialog
      :modelValue="pendingRoleChange !== null"
      :title="pendingRoleChange ? `调整 ${pendingRoleChange.name} 的权限` : ''"
      :message="pendingRoleChange ? `确定将 ${pendingRoleChange.name} 的角色变更为「${pendingRoleChange.role === 'EDITOR' ? '编辑者' : '浏览者'}」？编辑者可修改族谱，浏览者仅可查看。` : ''"
      confirmLabel="确认调整"
      tone="warning"
      @confirm="confirmRoleChange"
      @cancel="cancelRoleChange"
      @update:model-value="(v: boolean) => { if (!v) cancelRoleChange() }"
    />
  </div>
</template>
