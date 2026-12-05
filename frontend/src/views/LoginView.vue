<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import LoginForm from '../components/LoginForm.vue'
import RegisterForm from '../components/RegisterForm.vue'
import DarkModeToggle from '../components/DarkModeToggle.vue'
import { login } from '../api/auth'
import { redeemClaimInvite } from '../api/claim'
import { getUserErrorMessage } from '../api/http'
import { navigateAfterLogin } from '../api/authNavigation'

const route = useRoute()
const router = useRouter()

const isRegister = computed(() => route.name === 'register')
const transitionName = ref<'auth-forward' | 'auth-backward'>('auth-forward')

watch(isRegister, (next, prev) => {
  transitionName.value = next && !prev ? 'auth-forward' : 'auth-backward'
})
const claimCode = computed(() => String(route.query.claimCode || '').trim())
const registerTarget = computed(() =>
  claimCode.value ? { name: 'register', query: { claimCode: claimCode.value } } : '/register',
)
const loginTarget = computed(() =>
  claimCode.value ? { name: 'login', query: { claimCode: claimCode.value } } : '/login',
)

const claimBannerError = ref('')
const claimProcessing = ref(false)

async function redeemAndRedirect(): Promise<boolean> {
  if (!claimCode.value) {
    navigateAfterLogin()
    return true
  }
  claimBannerError.value = ''
  claimProcessing.value = true
  try {
    const res = await redeemClaimInvite(claimCode.value)
    window.location.replace(`/publication/${res.publicationId}`)
    return true
  } catch (error: unknown) {
    claimBannerError.value = `${getUserErrorMessage(error, '认领码兑换失败')}（您已登录，可在族谱列表页重新输入认领码）`
    return false
  } finally {
    claimProcessing.value = false
  }
}

async function onLoginSuccess() {
  await redeemAndRedirect()
}

async function onRegistered(credentials: { username: string; password: string }) {
  if (!claimCode.value) return
  claimBannerError.value = ''
  claimProcessing.value = true
  try {
    await login(credentials)
    await redeemAndRedirect()
  } catch (error: unknown) {
    claimBannerError.value = getUserErrorMessage(error, '自动登录失败，请手动登录')
    claimProcessing.value = false
  }
}

function switchToLogin() {
  if (claimCode.value && claimProcessing.value) return
  router.push(claimCode.value ? { name: 'login', query: { claimCode: claimCode.value } } : { name: 'login' })
}
</script>

<template>
  <div class="auth-page">
    <div class="auth-top-bar">
      <DarkModeToggle />
    </div>
    <div v-if="claimCode || claimBannerError" class="claim-context-banner" :class="{ 'is-error': !!claimBannerError }">
      <span v-if="claimBannerError">{{ claimBannerError }}</span>
      <span v-else-if="claimProcessing">正在自动登录并完成人物认领...</span>
      <span v-else>已携带人物认领码 <strong>{{ claimCode }}</strong>，{{ isRegister ? '注册' : '登录' }}后将自动为您认领</span>
      <button v-if="claimBannerError" type="button" class="claim-continue-btn" @click="navigateAfterLogin()">
        进入族谱列表 →
      </button>
    </div>
    <div class="auth-transition-stage">
      <transition :name="transitionName">
        <RegisterForm
          v-if="isRegister"
          key="register"
          :loginTo="loginTarget"
          @registered="onRegistered"
          @switch="switchToLogin"
        />
        <LoginForm v-else key="login" :registerTo="registerTarget" @success="onLoginSuccess" />
      </transition>
    </div>
  </div>
</template>

<style scoped>
.auth-page {
  position: fixed;
  inset: 0;
  overflow-y: auto;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: var(--color-neutral-1);
}

.auth-top-bar {
  position: absolute;
  top: 18px;
  right: 18px;
  z-index: var(--z-popover);
  display: flex;
  justify-content: flex-end;
  padding: 8px 14px;
  border-radius: 999px;
  background: var(--color-neutral-2);
  border: 1px solid var(--color-neutral-4);
  backdrop-filter: blur(22px);
  -webkit-backdrop-filter: blur(22px);
  box-shadow: var(--shadow-whisper);
}

.claim-context-banner {
  position: absolute;
  top: 18px;
  left: 50%;
  transform: translateX(-50%);
  z-index: var(--z-popover);
  display: inline-flex;
  align-items: center;
  gap: 10px;
  max-width: min(640px, calc(100vw - 140px));
  padding: 8px 16px;
  border-radius: 999px;
  font-size: var(--text-copy-13);
  background: var(--color-card-fill);
  color: var(--color-neutral-8);
  border: 1px solid var(--color-neutral-4);
  box-shadow: var(--shadow-whisper);
}

.claim-context-banner.is-error {
  border-color: var(--color-error, #c53030);
  color: var(--color-error, #c53030);
}

.claim-continue-btn {
  border: none;
  background: transparent;
  color: inherit;
  font-weight: 600;
  cursor: pointer;
  text-decoration: underline;
  padding: 0;
}

.auth-transition-stage {
  position: relative;
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
}

/* 登录 ↔ 注册方向性平滑交叉滑入（等高卡片，纯 GPU translate3d + opacity） */
.auth-forward-enter-active,
.auth-backward-enter-active {
  transition: opacity var(--duration-slow) cubic-bezier(0.22, 1, 0.36, 1),
              transform var(--duration-slow) cubic-bezier(0.22, 1, 0.36, 1);
  will-change: opacity, transform;
}

.auth-forward-leave-active,
.auth-backward-leave-active {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  pointer-events: none;
  transition: opacity var(--duration-normal) cubic-bezier(0.4, 0, 0.2, 1),
              transform var(--duration-normal) cubic-bezier(0.4, 0, 0.2, 1);
  will-change: opacity, transform;
}

.auth-forward-enter-from {
  opacity: 0;
  transform: translate3d(24px, 0, 0);
}

.auth-forward-leave-to {
  opacity: 0;
  transform: translate3d(-24px, 0, 0);
}

.auth-backward-enter-from {
  opacity: 0;
  transform: translate3d(-24px, 0, 0);
}

.auth-backward-leave-to {
  opacity: 0;
  transform: translate3d(24px, 0, 0);
}

@media (prefers-reduced-motion: reduce) {
  .auth-forward-enter-active,
  .auth-forward-leave-active,
  .auth-backward-enter-active,
  .auth-backward-leave-active {
    transition: opacity var(--duration-fast) linear;
  }

  .auth-forward-enter-from,
  .auth-forward-leave-to,
  .auth-backward-enter-from,
  .auth-backward-leave-to {
    transform: none;
  }
}

@media (max-width: 640px) {
  .auth-page {
    padding: 64px 12px 16px;
    flex-direction: column;
    align-items: center;
    justify-content: flex-start;
  }

  .auth-top-bar {
    top: 8px;
    right: 8px;
  }

  .claim-context-banner {
    position: static;
    transform: none;
    max-width: 100%;
    margin-bottom: 8px;
    border-radius: var(--radius-md);
  }
}
</style>
