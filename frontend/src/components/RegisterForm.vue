<script setup lang="ts">
import { ArrowRight, Eye, EyeOff, Loader2 } from 'lucide-vue-next'
import { reactive, ref } from 'vue'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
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
    setTimeout(() => {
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
  <div class="auth-stage flex w-full items-center justify-center p-3 sm:p-6">
    <Card class="login-panel flex w-full max-w-[960px] flex-col gap-0 overflow-hidden rounded-xl border-border/80 bg-card p-0 shadow-sm lg:min-h-[600px] lg:flex-row">
      <!-- 左侧：品牌展示 -->
      <aside class="brand-section relative flex flex-1 items-center overflow-hidden border-b border-border bg-secondary p-7 sm:p-10 lg:border-r lg:border-b-0">
        <div class="relative z-10 flex min-h-full w-full flex-col justify-between gap-8">
          <div class="flex items-start justify-between">
            <div class="flex items-center gap-2.5">
              <div class="flex size-11 items-center justify-center rounded-lg bg-primary font-serif text-2xl text-primary-foreground shadow-sm">
                溯
              </div>
              <span class="text-xs font-medium tracking-[0.12em] text-muted-foreground">GUIYUAN</span>
            </div>
            <div class="text-[10px] font-medium tracking-[0.08em] text-muted-foreground/80">02 // ORIGINS</div>
          </div>

          <div class="my-auto py-4">
            <div class="mb-2 text-[10px] font-medium tracking-[0.16em] text-primary">CHAPTER II</div>
            <h1 class="m-0 font-serif text-3xl leading-[1.15] font-medium tracking-wide text-foreground sm:text-4xl">
              星火<span class="italic">初绽</span><br />
              长卷<span class="text-primary">新启</span>
            </h1>
            <hr class="my-5 h-0.5 w-14 border-none bg-primary/40" />
            <p class="m-0 max-w-xs text-sm leading-7 text-muted-foreground italic">
              所有的传承都源于一次落笔，<br />
              跨越时光的经纬，<br />
              在此续写属于家族的共同记忆。
            </p>
          </div>

          <div class="flex justify-between">
            <div class="flex flex-col gap-0.5">
              <span class="text-[10px] font-medium tracking-[0.1em] text-muted-foreground/80">AESTHETICS</span>
              <span class="text-xs font-medium text-foreground/85">Timeless Design</span>
            </div>
            <div class="flex flex-col gap-0.5 text-right">
              <span class="text-[10px] font-medium tracking-[0.1em] text-muted-foreground/80">EDITION</span>
              <span class="text-xs font-medium text-foreground/85">Volume. II</span>
            </div>
          </div>
        </div>
      </aside>

      <!-- 右侧：注册表单 -->
      <main class="form-section flex flex-1 items-center bg-background p-7 sm:p-12">
        <div class="mx-auto w-full max-w-[380px]">
          <div class="mb-7">
            <div class="mb-3.5 h-0.5 w-6 rounded-full bg-primary/40" />
            <h2 class="m-0 mb-2 font-serif text-2xl font-medium text-foreground">创建账号</h2>
            <p class="m-0 text-sm text-muted-foreground italic">填写基础信息，加入家族修谱</p>
          </div>

          <form class="flex flex-col gap-4" @submit.prevent="onSubmit">
            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div class="flex flex-col gap-1.5">
                <Label for="reg-username">设置账号</Label>
                <Input
                  id="reg-username"
                  v-model="form.username"
                  type="text"
                  placeholder="3–30位字母、数字或手机号"
                  required
                  class="h-10 bg-secondary/70"
                />
              </div>

              <div class="flex flex-col gap-1.5">
                <Label for="reg-nickname">姓名 / 昵称（可选）</Label>
                <Input
                  id="reg-nickname"
                  v-model="form.nickname"
                  type="text"
                  placeholder="如：张三"
                  class="h-10 bg-secondary/70"
                />
              </div>
            </div>

            <div class="flex flex-col gap-1.5">
              <Label for="reg-password">设置密码</Label>
              <div class="relative">
                <Input
                  id="reg-password"
                  v-model="form.password"
                  :type="showPassword ? 'text' : 'password'"
                  placeholder="至少 8 位，需含大小写字母与数字"
                  required
                  class="h-10 bg-secondary/70 pr-10"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  class="password-toggle absolute top-1/2 right-1 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  aria-label="切换密码显示"
                  @click="showPassword = !showPassword"
                >
                  <EyeOff v-if="showPassword" class="size-4" />
                  <Eye v-else class="size-4" />
                </Button>
              </div>
              <p class="m-0 text-xs leading-snug text-muted-foreground">
                8–100 位，须同时包含大写字母、小写字母和数字（如 Zhang123）
              </p>
            </div>

            <div class="flex flex-col gap-1.5">
              <Label for="reg-confirm">确认密码</Label>
              <Input
                id="reg-confirm"
                v-model="form.confirmPassword"
                :type="showPassword ? 'text' : 'password'"
                placeholder="再次输入密码"
                required
                class="h-10 bg-secondary/70"
              />
            </div>

            <Button type="submit" size="lg" class="submit-btn mt-1 w-full" :disabled="loading">
              <Loader2 v-if="loading" class="size-4 animate-spin" />
              <span v-if="loading">正在创建...</span>
              <template v-else>
                <span>注 册</span>
                <ArrowRight class="size-4" />
              </template>
            </Button>

            <Alert v-if="errorMsg" variant="destructive" class="error-banner">
              <AlertDescription>{{ errorMsg }}</AlertDescription>
            </Alert>
            <Alert v-if="successMsg" variant="success" class="success-banner">
              <AlertDescription>{{ successMsg }}</AlertDescription>
            </Alert>

            <p class="m-0 text-center text-xs text-muted-foreground">
              注册即表示您同意我们的
              <router-link to="/terms" class="text-foreground underline underline-offset-2 hover:text-primary">服务条款</router-link>
              与
              <router-link to="/privacy" class="text-foreground underline underline-offset-2 hover:text-primary">隐私政策</router-link>
            </p>
          </form>

          <p class="mt-5 text-center text-sm text-muted-foreground">
            已有账号？
            <router-link v-if="loginTo" :to="loginTo" class="font-medium text-primary hover:underline">立即登录</router-link>
            <Button v-else type="button" variant="link" class="h-auto p-0 font-medium" @click="emit('switch')">立即登录</Button>
          </p>
        </div>
      </main>
    </Card>
  </div>
</template>
