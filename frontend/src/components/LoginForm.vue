<script setup lang="ts">
import { ArrowRight, Eye, EyeOff, Loader2 } from 'lucide-vue-next'
import { reactive, ref } from 'vue'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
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
const rememberMe = ref(true)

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
            <div class="text-[10px] font-medium tracking-[0.08em] text-muted-foreground/80">01 // VISIONS</div>
          </div>

          <div class="my-auto py-4">
            <div class="mb-2 text-[10px] font-medium tracking-[0.16em] text-primary">CHAPTER I</div>
            <h1 class="m-0 font-serif text-3xl leading-[1.15] font-medium tracking-wide text-foreground sm:text-4xl">
              万物<span class="italic">逆旅</span><br />
              百代<span class="text-primary">过客</span>
            </h1>
            <hr class="my-5 h-0.5 w-14 border-none bg-primary/40" />
            <p class="m-0 max-w-xs text-sm leading-7 text-muted-foreground italic">
              我们在时间的缝隙中寻找来处，<br />
              在浩瀚的星海里标记归途。<br />
              每一段记忆，都是抵抗遗忘的史诗。
            </p>
          </div>

          <div class="flex justify-between">
            <div class="flex flex-col gap-0.5">
              <span class="text-[10px] font-medium tracking-[0.1em] text-muted-foreground/80">AESTHETICS</span>
              <span class="text-xs font-medium text-foreground/85">Timeless Design</span>
            </div>
            <div class="flex flex-col gap-0.5 text-right">
              <span class="text-[10px] font-medium tracking-[0.1em] text-muted-foreground/80">EDITION</span>
              <span class="text-xs font-medium text-foreground/85">Volume. I</span>
            </div>
          </div>
        </div>
      </aside>

      <!-- 右侧：登录表单 -->
      <main class="form-section flex flex-1 items-center bg-background p-7 sm:p-12 lg:px-12 lg:py-16">
        <div class="mx-auto w-full max-w-[380px]">
          <div class="mb-10">
            <div class="mb-4 h-0.5 w-6 rounded-full bg-primary/40" />
            <h2 class="m-0 mb-2 font-serif text-2xl font-medium text-foreground">欢迎回来</h2>
            <p class="m-0 text-sm text-muted-foreground italic">念念不忘，必有回响</p>
          </div>

          <form class="flex flex-col gap-5" @submit.prevent="onSubmit">
            <div class="flex flex-col gap-2">
              <Label for="login-username" class="tracking-wider uppercase">账号 / 邮箱</Label>
              <Input
                id="login-username"
                v-model="form.username"
                type="text"
                required
                class="h-11 bg-secondary/70 px-3.5 text-[15px]"
              />
            </div>

            <div class="flex flex-col gap-2">
              <Label for="login-password" class="tracking-wider uppercase">登录密码</Label>
              <div class="relative">
                <Input
                  id="login-password"
                  v-model="form.password"
                  :type="showPassword ? 'text' : 'password'"
                  required
                  class="h-11 bg-secondary/70 px-3.5 pr-10 text-[15px]"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  class="password-toggle absolute top-1/2 right-1.5 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  aria-label="切换密码显示"
                  @click="showPassword = !showPassword"
                >
                  <EyeOff v-if="showPassword" class="size-4" />
                  <Eye v-else class="size-4" />
                </Button>
              </div>
            </div>

            <div class="flex items-center justify-between">
              <label class="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-muted-foreground select-none">
                <input v-model="rememberMe" type="checkbox" class="size-4 accent-primary" />
                <span>保持登录</span>
              </label>
              <a href="#" class="text-xs font-medium text-muted-foreground transition-colors hover:text-primary">
                忘记密码？
              </a>
            </div>

            <Button type="submit" size="lg" class="submit-btn w-full" :disabled="loading">
              <Loader2 v-if="loading" class="size-4 animate-spin" />
              <span v-if="loading">正在登录...</span>
              <template v-else>
                <span>登 录</span>
                <ArrowRight class="size-4" />
              </template>
            </Button>

            <Alert v-if="errorMsg" variant="destructive" class="error-banner">
              <AlertDescription>{{ errorMsg }}</AlertDescription>
            </Alert>
          </form>

          <p class="mt-8 text-center text-sm text-muted-foreground">
            还没有账号？
            <router-link :to="registerTo ?? '/register'" class="font-medium text-primary hover:underline">
              立即注册
            </router-link>
          </p>
        </div>
      </main>
    </Card>
  </div>
</template>
