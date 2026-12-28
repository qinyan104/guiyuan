<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { bootstrapAuthSession } from './api/authSession'
import { resetDemoStorage } from './api/desktopAdapter'
import { isDemoMode } from './api/desktopMode'
import { getAccessToken } from './api/tokenStore'
import CommandKPalette from './components/CommandKPalette.vue'
import BaseDialog from './components/BaseDialog.vue'
import ToastHost from './components/ToastHost.vue'
import BaseButton from './components/BaseButton.vue'

const router = useRouter()
const route = useRoute()

const authReady = ref(false)
const conflictMessage = ref<string | null>(null)
const demoMode = isDemoMode()
const browserWindow = globalThis.window

function handleReload() {
  browserWindow.location.reload()
}

function handleResetDemo() {
  resetDemoStorage()
}

function handleConcurrencyConflict(event: Event) {
  const conflictEvent = event as CustomEvent<{ message?: string }>
  conflictMessage.value = conflictEvent.detail?.message || '数据已被他人修改。'
}

onMounted(async () => {
  browserWindow.addEventListener('concurrency-conflict', handleConcurrencyConflict)

  const sessionTokenAtStart = getAccessToken()
  const restored = sessionTokenAtStart ? true : await bootstrapAuthSession()

  if (restored && route.name === 'login') {
    await router.replace({ name: 'dashboard' })
  } else if (!restored && sessionTokenAtStart && !route.meta.public && !getAccessToken()) {
    await router.replace({ name: 'login' })
  }

  authReady.value = true
})

onBeforeUnmount(() => {
  browserWindow.removeEventListener('concurrency-conflict', handleConcurrencyConflict)
})
</script>

<template>
  <!-- 加载画面 -->
  <div v-if="!authReady" class="app-loading-shell">
    <div class="app-loading-spinner"></div>
    <span class="app-loading-text">正在恢复登录状态...</span>
  </div>

  <router-view v-else v-slot="{ Component }">
    <transition name="page-fade" mode="out-in">
      <!-- 路由页可能有多个根节点；过渡必须作用于单元素，且同一布局内切换不重建共享状态。 -->
      <div :key="(route.meta.layoutKey as string | undefined) || route.matched[0]?.path">
        <component :is="Component" />
      </div>
    </transition>
  </router-view>

  <ToastHost />
  <CommandKPalette />

  <!-- 在线演示模式提示条（仅 build:demo 时渲染） -->
  <div v-if="demoMode" class="demo-mode-badge" role="status" aria-live="polite">
    <span>演示模式 · 数据仅存浏览器本地</span>
    <button type="button" class="demo-mode-reset" @click="handleResetDemo">重置示例</button>
  </div>

  <!-- 并发冲突弹窗 -->
  <BaseDialog :visible="!!conflictMessage" title="数据版本冲突" zIndex="var(--z-critical)" @update:visible="conflictMessage = null">
    <p style="color: var(--color-neutral-7); margin: 0 0 16px; text-align: center;">{{ conflictMessage }}</p>
    <template #footer>
      <BaseButton
        variant="primary"
        @click="handleReload"
      >
        立即刷新
      </BaseButton>
    </template>
  </BaseDialog>
</template>

<style scoped>
/* ── 全屏加载 ── */
.app-loading-shell {
  position: fixed;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 16px;
  background: var(--color-neutral-1);
  z-index: var(--z-modal);
}

.app-loading-spinner {
  width: 40px;
  height: 40px;
  border: 3px solid var(--color-neutral-4);
  border-top-color: var(--color-accent);
  border-radius: 50%;
  animation: app-spin 1s linear infinite;
}

.app-loading-text {
  font-size: var(--text-copy-14);
  color: var(--color-neutral-7);
}

@keyframes app-spin {
  to { transform: rotate(360deg); }
}

.demo-mode-badge {
  position: fixed;
  left: 16px;
  bottom: 16px;
  z-index: var(--z-popover);
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 6px 12px;
  border-radius: var(--radius-pill);
  border: 1px solid var(--color-neutral-4);
  background: var(--color-neutral-1);
  color: var(--color-neutral-7);
  font-size: var(--text-copy-13);
  box-shadow: var(--shadow-sm);
}

.demo-mode-reset {
  border: none;
  background: transparent;
  color: var(--color-accent);
  font-size: var(--text-copy-13);
  cursor: pointer;
  padding: 0;
  text-decoration: underline;
}
</style>
