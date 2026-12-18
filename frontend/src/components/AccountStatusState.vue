<script setup lang="ts">
import BaseEmptyState from './BaseEmptyState.vue'

defineProps<{
  loading: boolean
  hasError: boolean
  isEmpty: boolean
}>()
</script>

<template>
  <div v-if="loading" class="flex flex-col items-center justify-center gap-3 py-8 text-xs text-muted-foreground">
    <div class="spinner size-6 animate-spin rounded-full border-2 border-muted border-t-primary" />
    <span>加载账号列表...</span>
  </div>

  <BaseEmptyState
    v-if="!loading && !hasError && isEmpty"
    icon="users"
    size="sm"
    title="还没有账号"
    description="点击“派生账号”为在世族人创建。"
  />
</template>
