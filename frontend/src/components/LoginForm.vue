<script setup lang="ts">
import { Eye, EyeOff, Loader2 } from 'lucide-vue-next'
import { reactive, ref } from 'vue'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { login, type LoginRequest } from '../api/auth'
import { getUserErrorMessage } from '../api/http'

defineProps<{
  registerTo?: string | Record<string, unknown>
}>()

const emit = defineEmits<{
  (e: 'success', username: string): void
}>()

const form = reactive<LoginRequest>({ username: '', password: '' })
const errorMsg = ref('')
const loading = ref(false)
const showPassword = ref(false)

async function onSubmit() {
  errorMsg.value = ''
  loading.value = true

  try {
    const data = await login(form)
    emit('success', data.username)
  } catch (error: unknown) {
    errorMsg.value = getUserErrorMessage(error, '登录失败，请稍后重试')
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <div class="auth-stage flex w-full items-center justify-center">
    <div class="login-panel w-full max-w-[380px] rounded-xl border border-border bg-card p-6 shadow-xs sm:p-8 lg:border-0 lg:bg-transparent lg:p-0 lg:shadow-none">
      <div class="mb-7 space-y-1.5">
        <h1 class="m-0 text-2xl font-semibold tracking-tight text-foreground">欢迎回来</h1>
        <p class="m-0 text-sm text-muted-foreground">输入账号和密码，继续管理您的家族世系</p>
      </div>

      <form class="auth-form flex flex-col gap-4" @submit.prevent="onSubmit">
        <div class="input-group flex flex-col gap-1.5">
          <Label for="login-username">账号</Label>
          <Input
            id="login-username"
            v-model="form.username"
            type="text"
            autocomplete="username"
            placeholder="请输入账号或邮箱"
            required
          />
        </div>

        <div class="input-group flex flex-col gap-1.5">
          <Label for="login-password">密码</Label>
          <div class="relative">
            <Input
              id="login-password"
              v-model="form.password"
              :type="showPassword ? 'text' : 'password'"
              autocomplete="current-password"
              placeholder="请输入登录密码"
              required
              class="pr-9"
            />
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              class="password-toggle absolute top-1/2 right-1 size-7 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              aria-label="切换密码显示"
              @click="showPassword = !showPassword"
            >
              <EyeOff v-if="showPassword" class="size-4" />
              <Eye v-else class="size-4" />
            </Button>
          </div>
        </div>

        <Alert v-if="errorMsg" variant="destructive" class="error-banner rounded-lg">
          <AlertDescription>{{ errorMsg }}</AlertDescription>
        </Alert>

        <Button type="submit" class="submit-btn mt-1 h-9 w-full" :disabled="loading">
          <Loader2 v-if="loading" class="size-4 animate-spin" />
          <span>{{ loading ? '正在登录...' : '登录' }}</span>
        </Button>
      </form>

      <p class="mt-6 mb-0 text-center text-sm text-muted-foreground">
        还没有账号？
        <router-link :to="registerTo ?? '/register'" class="font-medium text-foreground underline underline-offset-4 hover:opacity-80">
          立即注册
        </router-link>
      </p>
    </div>
  </div>
</template>
