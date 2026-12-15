<script setup lang="ts">
import { Eye, EyeOff, Loader2 } from 'lucide-vue-next'
import { onBeforeUnmount, reactive, ref } from 'vue'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { register, type RegisterRequest } from '../api/auth'
import { getUserErrorMessage } from '../api/http'

defineProps<{
  loginTo?: string | Record<string, unknown>
}>()

const emit = defineEmits<{
  (e: 'success'): void
  (e: 'switch'): void
  (e: 'registered', credentials: { username: string; password: string }): void
}>()

const form = reactive<RegisterRequest & { confirmPassword: string }>({
  username: '',
  password: '',
  nickname: '',
  confirmPassword: '',
})

const errorMsg = ref('')
const successMsg = ref('')
const loading = ref(false)
const showPassword = ref(false)
let redirectTimer: ReturnType<typeof setTimeout> | null = null

onBeforeUnmount(() => {
  if (redirectTimer) {
    clearTimeout(redirectTimer)
    redirectTimer = null
  }
})

function hasValidPasswordComplexity(password: string): boolean {
  return /[a-z]/.test(password) && /[A-Z]/.test(password) && /\d/.test(password)
}

async function onSubmit() {
  errorMsg.value = ''
  successMsg.value = ''

  const username = form.username.trim()
  if (username.length < 3) {
    errorMsg.value = '账号至少需要 3 个字符'
    return
  }
  if (username.length > 30) {
    errorMsg.value = '账号不能超过 30 个字符'
    return
  }
  if (form.password.length < 8) {
    errorMsg.value = '密码至少需要 8 个字符'
    return
  }
  if (!hasValidPasswordComplexity(form.password)) {
    errorMsg.value = '密码需同时包含大写字母、小写字母和数字'
    return
  }
  if (form.password !== form.confirmPassword) {
    errorMsg.value = '两次输入的密码不一致'
    return
  }

  loading.value = true

  try {
    await register({
      username,
      password: form.password,
      nickname: form.nickname?.trim() || undefined,
    })
    emit('registered', { username, password: form.password })
    successMsg.value = '注册成功，正在返回登录页'
    redirectTimer = setTimeout(() => {
      emit('success')
      emit('switch')
    }, 1200)
  } catch (error: unknown) {
    errorMsg.value = getUserErrorMessage(error, '注册失败，请稍后重试')
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <div class="auth-stage flex w-full items-center justify-center">
    <div class="login-panel w-full max-w-[400px] rounded-xl border border-border bg-card p-6 shadow-xs sm:p-8 lg:border-0 lg:bg-transparent lg:p-0 lg:shadow-none">
      <div class="mb-7 space-y-1.5">
        <h1 class="m-0 text-2xl font-semibold tracking-tight text-foreground">创建账号</h1>
        <p class="m-0 text-sm text-muted-foreground">填写基础信息，加入家族世系协作</p>
      </div>

      <form class="auth-form flex flex-col gap-4" @submit.prevent="onSubmit">
        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div class="input-group flex flex-col gap-1.5">
            <Label for="reg-username">账号</Label>
            <Input
              id="reg-username"
              v-model="form.username"
              type="text"
              autocomplete="username"
              placeholder="3–30 位字母或数字"
              required
            />
          </div>

          <div class="input-group flex flex-col gap-1.5">
            <Label for="reg-nickname">姓名 / 昵称（可选）</Label>
            <Input
              id="reg-nickname"
              v-model="form.nickname"
              type="text"
              autocomplete="name"
              placeholder="如：张三"
            />
          </div>
        </div>

        <div class="input-group flex flex-col gap-1.5">
          <Label for="reg-password">设置密码</Label>
          <div class="relative">
            <Input
              id="reg-password"
              v-model="form.password"
              :type="showPassword ? 'text' : 'password'"
              autocomplete="new-password"
              placeholder="至少 8 位，含大小写字母与数字"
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
          <p class="m-0 text-xs leading-snug text-muted-foreground">
            8–100 位，须同时包含大写字母、小写字母和数字
          </p>
        </div>

        <div class="input-group flex flex-col gap-1.5">
          <Label for="reg-confirm">确认密码</Label>
          <Input
            id="reg-confirm"
            v-model="form.confirmPassword"
            :type="showPassword ? 'text' : 'password'"
            autocomplete="new-password"
            placeholder="再次输入密码"
            required
          />
        </div>

        <Alert v-if="errorMsg" variant="destructive" class="error-banner rounded-lg">
          <AlertDescription>{{ errorMsg }}</AlertDescription>
        </Alert>
        <Alert v-if="successMsg" variant="success" class="success-banner rounded-lg">
          <AlertDescription>{{ successMsg }}</AlertDescription>
        </Alert>

        <Button type="submit" class="submit-btn mt-1 h-9 w-full" :disabled="loading">
          <Loader2 v-if="loading" class="size-4 animate-spin" />
          <span>{{ loading ? '正在创建...' : '注册' }}</span>
        </Button>

        <p class="m-0 text-center text-xs text-muted-foreground">
          注册即表示您同意
          <router-link to="/terms" class="text-foreground underline underline-offset-4 hover:opacity-80">使用说明</router-link>
          与
          <router-link to="/privacy" class="text-foreground underline underline-offset-4 hover:opacity-80">隐私说明</router-link>
        </p>
      </form>

      <p class="mt-6 mb-0 text-center text-sm text-muted-foreground">
        已有账号？
        <router-link v-if="loginTo" :to="loginTo" class="font-medium text-foreground underline underline-offset-4 hover:opacity-80">
          立即登录
        </router-link>
        <Button v-else type="button" variant="link" class="h-auto p-0 font-medium text-foreground underline underline-offset-4" @click="emit('switch')">
          立即登录
        </Button>
      </p>
    </div>
  </div>
</template>
