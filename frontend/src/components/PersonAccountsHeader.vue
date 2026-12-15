<script setup lang="ts">
import { AlertCircle, Share2, Trash2, X } from 'lucide-vue-next'
import BaseButton from './BaseButton.vue'
import { Alert, AlertDescription } from '@/components/ui/alert'

defineProps<{
  totalAccounts: number
  aliveAccounts: number
  loading: boolean
  deriving: boolean
  cleaningOrphans: boolean
  error: string | null
}>()

defineEmits<{
  (event: 'derive'): void
  (event: 'cleanup-orphans'): void
  (event: 'dismiss-error'): void
}>()
</script>

<template>
  <div class="mb-2 flex items-center justify-between gap-2">
    <h4 class="m-0 text-base font-semibold text-foreground">族人账号</h4>
    <span v-if="totalAccounts > 0" class="text-xs text-muted-foreground">
      {{ totalAccounts }} 人 / <strong class="font-semibold text-foreground">{{ aliveAccounts }}</strong> 人在世
    </span>
  </div>
  <p class="m-0 mb-4 text-xs text-muted-foreground">
    为在世族人创建登录账号，他们即可自行维护个人信息。
  </p>

  <Alert v-if="error" variant="destructive" class="mb-3 flex items-center justify-between gap-2 rounded-xl">
    <div class="flex items-center gap-2">
      <AlertCircle class="size-4 shrink-0" />
      <AlertDescription>{{ error }}</AlertDescription>
    </div>
    <button
      type="button"
      class="inline-flex size-6 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent text-current hover:bg-black/10"
      aria-label="关闭错误提示"
      @click="$emit('dismiss-error')"
    >
      <X class="size-3.5" />
    </button>
  </Alert>

  <div class="mb-4 flex flex-col gap-2.5 sm:flex-row">
    <BaseButton
      variant="primary"
      size="sm"
      :disabled="loading || deriving"
      @click="$emit('derive')"
    >
      <Share2 class="size-3.5" />
      <span>{{ deriving ? '派生中...' : '派生账号' }}</span>
    </BaseButton>
    <BaseButton
      variant="secondary"
      size="sm"
      :disabled="loading || cleaningOrphans"
      @click="$emit('cleanup-orphans')"
    >
      <Trash2 class="size-3.5" />
      <span>{{ cleaningOrphans ? '清理中...' : '清理空悬账号' }}</span>
    </BaseButton>
  </div>
</template>
