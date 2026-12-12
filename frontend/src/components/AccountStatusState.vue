<script setup lang="ts">
import BaseEmptyState from './BaseEmptyState.vue'

defineProps<{
  loading: boolean
  hasError: boolean
  isEmpty: boolean
}>()
</script>

<template>
  <div v-if="loading" class="loading-state">
    <div class="spinner"></div>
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

<style scoped>
.loading-state { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; padding: 32px 20px; color: var(--color-neutral-6); font-size: var(--text-copy-13); }
.spinner { width: 24px; height: 24px; border: 2px solid var(--color-neutral-3); border-top-color: var(--color-accent); border-radius: 50%; animation: spin 0.8s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
</style>
