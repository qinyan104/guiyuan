<script setup lang="ts">
import { ref, onMounted, computed, watch } from 'vue'
import { Check, Copy, Link2, Loader2, Plus } from 'lucide-vue-next'
import ConfirmDialog from './ConfirmDialog.vue'
import BaseEmptyState from './BaseEmptyState.vue'
import BaseTag from './BaseTag.vue'
import { createShareLink, listShareLinks, revokeShareLink, type ShareLinkSummary } from '../api/shareManage'
import { getUserErrorMessage } from '../api/http'
import BaseButton from './BaseButton.vue'
import { Alert, AlertDescription } from '@/components/ui/alert'

const props = defineProps<{
  publicationId: number
}>()

const links = ref<ShareLinkSummary[]>([])
const loading = ref(false)
const creating = ref(false)
const error = ref<string | null>(null)

const showCreateForm = ref(false)
const allowExport = ref(false)
const expiresInDays = ref(30)
const pendingRevokeLinkId = ref<number | null>(null)

const newToken = ref<string | null>(null)
const newTokenCopied = ref(false)
const newShareUrl = computed(() => (newToken.value ? `${window.location.origin}/share/${newToken.value}` : ''))

let shareLinkLoadGeneration = 0

async function load() {
  const myGeneration = ++shareLinkLoadGeneration
  loading.value = true
  error.value = null
  try {
    const items = await listShareLinks(props.publicationId)
    if (myGeneration !== shareLinkLoadGeneration) return
    links.value = items
  } catch (err: unknown) {
    error.value = getUserErrorMessage(err, '加载失败')
  } finally {
    loading.value = false
  }
}

async function handleCreate() {
  creating.value = true
  error.value = null
  try {
    const result = await createShareLink(props.publicationId, {
      allowExport: allowExport.value,
      expiresInDays: expiresInDays.value,
    })
    newToken.value = result.token
    showCreateForm.value = false
    await load()
  } catch (err: unknown) {
    error.value = getUserErrorMessage(err, '创建失败')
  } finally {
    creating.value = false
  }
}

async function handleRevoke(linkId: number) {
  pendingRevokeLinkId.value = linkId
}

async function confirmRevoke() {
  const linkId = pendingRevokeLinkId.value
  if (linkId === null) return
  error.value = null
  try {
    await revokeShareLink(props.publicationId, linkId)
    await load()
  } catch (err: unknown) {
    error.value = getUserErrorMessage(err, '撤销失败')
  } finally {
    pendingRevokeLinkId.value = null
  }
}

function cancelRevoke() {
  pendingRevokeLinkId.value = null
}

function copyShareUrl() {
  if (!newToken.value) return
  const url = `${window.location.origin}/share/${newToken.value}`
  if (!navigator.clipboard?.writeText) {
    error.value = '当前浏览器不支持自动复制，请手动复制上方链接'
    return
  }
  navigator.clipboard
    .writeText(url)
    .then(() => {
      newTokenCopied.value = true
      setTimeout(() => {
        newTokenCopied.value = false
      }, 2000)
    })
    .catch(() => {
      error.value = '自动复制失败，请手动复制上方链接'
    })
}

function dismissNewToken() {
  newToken.value = null
  newTokenCopied.value = false
}

function formatDate(dateStr: string | null): string {
  if (!dateStr) return '-'
  return new Date(dateStr).toLocaleString()
}

function statusLabel(link: ShareLinkSummary): string {
  if (link.status === 'REVOKED') return '已撤销'
  if (link.status === 'EXPIRED' || link.expired) return '已过期'
  return '有效'
}

function statusVariant(link: ShareLinkSummary): 'error' | 'warning' | 'success' {
  if (link.status === 'REVOKED') return 'error'
  if (link.status === 'EXPIRED' || link.expired) return 'warning'
  return 'success'
}

onMounted(load)
watch(
  () => props.publicationId,
  () => {
    dismissNewToken()
    void load()
  },
)
</script>

<template>
  <div class="flex flex-col gap-4 p-1">
    <div class="flex items-center justify-between gap-2">
      <div class="flex items-center gap-2">
        <Link2 class="size-4 text-muted-foreground" />
        <h3 class="m-0 text-sm font-semibold text-foreground">分享链接</h3>
      </div>
      <BaseButton variant="primary" size="sm" @click="showCreateForm = !showCreateForm">
        <Plus v-if="!showCreateForm" class="size-3.5" />
        <span>{{ showCreateForm ? '取消' : '创建链接' }}</span>
      </BaseButton>
    </div>

    <Alert v-if="error" variant="destructive" class="rounded-xl">
      <AlertDescription>{{ error }}</AlertDescription>
    </Alert>

    <!-- New token display -->
    <div
      v-if="newToken"
      class="rounded-lg border border-amber-500/30 bg-amber-500/8 p-3.5"
    >
      <div class="mb-2 text-xs font-medium text-amber-800 dark:text-amber-300">
        此链接仅完整显示一次，请立即复制保存。
      </div>
      <div class="mb-3 break-all rounded-md border border-border bg-background px-3 py-2">
        <code class="font-mono text-xs text-foreground">{{ newShareUrl }}</code>
      </div>
      <div class="flex items-center gap-2">
        <BaseButton
          variant="primary"
          size="sm"
          :aria-label="newTokenCopied ? '已复制链接' : '复制分享链接'"
          @click="copyShareUrl"
        >
          <Check v-if="newTokenCopied" class="size-3.5" />
          <Copy v-else class="size-3.5" />
          <span>{{ newTokenCopied ? '已复制' : '复制链接' }}</span>
        </BaseButton>
        <BaseButton
          variant="ghost"
          size="sm"
          aria-label="关闭新链接提示"
          @click="dismissNewToken"
        >
          关闭
        </BaseButton>
      </div>
    </div>

    <!-- Create form -->
    <div
      v-if="showCreateForm"
      class="flex flex-col gap-3 rounded-lg border border-border bg-muted/40 p-3"
    >
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex flex-wrap items-center gap-4">
          <label class="flex cursor-pointer items-center gap-2 text-xs font-medium text-foreground">
            <input v-model="allowExport" type="checkbox" class="accent-primary" />
            <span>允许访客导出</span>
          </label>
          <label class="flex items-center gap-2 text-xs font-medium text-foreground">
            <span>有效期（天）</span>
            <input
              v-model.number="expiresInDays"
              data-plain
              type="number"
              min="1"
              max="365"
              class="h-8 w-16 rounded-md border border-border bg-background px-2 text-center text-xs tabular-nums text-foreground outline-none focus:border-ring"
            />
          </label>
        </div>
        <BaseButton variant="primary" size="sm" :disabled="creating" @click="handleCreate">
          {{ creating ? '创建中...' : '确认创建' }}
        </BaseButton>
      </div>
      <p data-slot="share-scope-hint" class="m-0 text-xs leading-relaxed text-muted-foreground">
        分享链接默认脱敏：在世者姓名打码，性别、宗族、字辈不显示。取消勾选「允许访客导出」只是关闭导出功能，访客仍然可以查看族谱画布。
      </p>
    </div>

    <!-- Links list -->
    <div v-if="loading" class="flex items-center justify-center gap-2 py-6 text-xs text-muted-foreground">
      <Loader2 class="size-4 animate-spin text-primary" />
      <span>加载中...</span>
    </div>
    <BaseEmptyState v-else-if="links.length === 0" size="sm" icon="link" title="暂无分享链接" />
    <div v-else class="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
      <div
        v-for="link in links"
        :key="link.id"
        class="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5"
      >
        <div class="flex flex-wrap items-center gap-2">
          <BaseTag size="sm" :variant="statusVariant(link)">{{ statusLabel(link) }}</BaseTag>
          <span class="text-xs text-muted-foreground">
            {{ link.allowExport ? '可导出' : '仅查看' }}
            · 创建于 {{ formatDate(link.createdAt) }}
            <template v-if="link.expiresAt"> · 有效期至 {{ formatDate(link.expiresAt) }}</template>
          </span>
        </div>
        <BaseButton
          v-if="link.status === 'ACTIVE' && !link.expired"
          variant="danger"
          size="sm"
          @click="handleRevoke(link.id)"
        >
          撤销
        </BaseButton>
      </div>
    </div>

    <ConfirmDialog
      :modelValue="pendingRevokeLinkId !== null"
      title="确定要撤销此分享链接吗"
      message="撤销后将无法恢复，原链接会立即失效。"
      confirmLabel="确认撤销"
      tone="danger"
      @confirm="confirmRevoke"
      @cancel="cancelRevoke"
      @update:model-value="(v: boolean) => { if (!v) cancelRevoke() }"
    />
  </div>
</template>
