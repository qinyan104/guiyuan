<script setup lang="ts">
import { ArrowLeft } from 'lucide-vue-next'
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import authHeroImg from '../assets/auth-hero.jpg'
import BrandMark from '../components/BrandMark.vue'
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
  <div class="flex min-h-dvh flex-col bg-background text-foreground lg:flex-row">
    <!-- 左侧：建筑水波光影主视觉（桌面端 50% 分屏） -->
    <aside class="auth-brand-stage relative hidden flex-col justify-between overflow-hidden bg-zinc-950 p-10 text-zinc-50 lg:flex lg:w-[48%] xl:w-1/2 xl:p-14">
      <img
        :src="authHeroImg"
        alt=""
        aria-hidden="true"
        class="pointer-events-none absolute inset-0 size-full object-cover object-center select-none"
      />
      <div
        class="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/45 via-transparent to-black/65"
        aria-hidden="true"
      />

      <!-- 左上角：无框纯矢量回纹 + 归源 -->
      <div class="relative z-10">
        <router-link
          to="/"
          class="inline-flex items-center gap-2.5 text-zinc-50 no-underline transition-opacity hover:opacity-85"
        >
          <BrandMark size="md" :framed="false" class="size-6 text-zinc-50" />
          <span class="text-base font-medium tracking-[0.08em]">归源</span>
        </router-link>
      </div>

      <!-- 左下角：一句克制短句 -->
      <div class="relative z-10">
        <p class="m-0 font-serif text-xl font-normal tracking-[0.14em] text-zinc-100/95 xl:text-2xl">
          所来有迹，所归有源。
        </p>
      </div>
    </aside>

    <!-- 右侧：认证表单栏 -->
    <div class="flex flex-1 flex-col bg-background">
      <!-- 顶部导航 -->
      <header class="flex h-14 shrink-0 items-center justify-between px-5 sm:px-8">
        <!-- 移动端显示品牌标识 -->
        <router-link
          to="/"
          class="inline-flex items-center gap-2 text-sm font-semibold tracking-tight text-foreground no-underline transition-opacity hover:opacity-80 lg:hidden"
        >
          <BrandMark size="sm" />
          <span>归源</span>
        </router-link>

        <!-- 桌面端显示返回首页 -->
        <router-link
          to="/"
          class="hidden items-center gap-1.5 text-xs font-medium text-muted-foreground no-underline transition-colors hover:text-foreground lg:inline-flex"
        >
          <ArrowLeft class="size-3.5" />
          <span>返回首页</span>
        </router-link>

        <DarkModeToggle />
      </header>

      <!-- 主表单区 -->
      <main class="flex flex-1 flex-col items-center justify-center px-6 py-8">
        <div
          v-if="claimCode || claimBannerError"
          class="mb-5 flex w-full max-w-[380px] flex-wrap items-center justify-between gap-2 rounded-lg border px-3.5 py-2.5 text-xs leading-relaxed"
          :class="
            claimBannerError
              ? 'border-destructive/30 bg-destructive/8 text-destructive'
              : 'border-border bg-card text-foreground'
          "
        >
          <span v-if="claimBannerError">{{ claimBannerError }}</span>
          <span v-else-if="claimProcessing">正在自动登录并完成人物认领...</span>
          <span v-else>
            已携带人物认领码 <strong class="font-mono font-semibold">{{ claimCode }}</strong>，{{ isRegister ? '注册' : '登录' }}后将自动认领
          </span>
          <button
            v-if="claimBannerError"
            type="button"
            class="cursor-pointer border-0 bg-transparent p-0 font-medium text-current underline underline-offset-2"
            @click="navigateAfterLogin()"
          >
            进入族谱列表 →
          </button>
        </div>

        <div class="relative flex w-full items-center justify-center">
          <transition :name="transitionName" mode="out-in">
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
      </main>

      <!-- 底部说明链接 -->
      <footer class="flex shrink-0 items-center justify-center gap-4 px-4 py-5 text-xs text-muted-foreground">
        <router-link to="/terms" class="text-muted-foreground no-underline transition-colors hover:text-foreground">
          使用说明
        </router-link>
        <span aria-hidden="true">·</span>
        <router-link to="/privacy" class="text-muted-foreground no-underline transition-colors hover:text-foreground">
          隐私说明
        </router-link>
      </footer>
    </div>
  </div>
</template>

<style scoped>
.auth-forward-enter-active,
.auth-backward-enter-active,
.auth-forward-leave-active,
.auth-backward-leave-active {
  transition:
    opacity var(--duration-fast) ease,
    transform var(--duration-fast) ease;
}

.auth-forward-enter-from {
  opacity: 0;
  transform: translate3d(12px, 0, 0);
}

.auth-forward-leave-to {
  opacity: 0;
  transform: translate3d(-12px, 0, 0);
}

.auth-backward-enter-from {
  opacity: 0;
  transform: translate3d(-12px, 0, 0);
}

.auth-backward-leave-to {
  opacity: 0;
  transform: translate3d(12px, 0, 0);
}
</style>
