<script setup lang="ts">
import { reactive, ref } from 'vue'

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
const focusedField = ref<string | null>(null)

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
  <div class="auth-stage">
    <div class="login-panel">
      <!-- 左侧：品牌展示（与 LoginForm 保持统一 Yohaku 纸面留白风格） -->
      <aside class="brand-section">
        <div class="editorial-layout">
          <div class="layout-header">
            <div class="logo-mark">
              <div class="logo-seal">溯</div>
              <span class="logo-text">GUIYUAN</span>
            </div>
            <div class="layout-meta">02 // ORIGINS</div>
          </div>

          <div class="layout-body">
            <div class="hero-eyebrow">CHAPTER II</div>
            <h1 class="hero-title">
              星火<span class="text-italic">初绽</span><br />
              长卷<span class="text-gradient">新启</span>
            </h1>
            <hr class="hero-divider" />
            <p class="hero-quote">
              所有的传承都源于一次落笔，<br />
              跨越时光的经纬，<br />
              在此续写属于家族的共同记忆。
            </p>
          </div>

          <div class="layout-footer">
            <div class="footer-info">
              <span class="info-label">AESTHETICS</span>
              <span class="info-value">Timeless Design</span>
            </div>
            <div class="footer-info text-right">
              <span class="info-label">EDITION</span>
              <span class="info-value">Volume. II</span>
            </div>
          </div>
        </div>
      </aside>

      <!-- 右侧：注册表单 -->
      <main class="form-section">
        <div class="form-wrapper">
          <div class="form-header">
            <h2 class="form-title">创建账号</h2>
            <p class="form-desc">填写基础信息，加入家族修谱</p>
          </div>

          <form class="auth-form" @submit.prevent="onSubmit">
            <div class="input-row">
              <div class="input-group" :class="{ 'is-focused': focusedField === 'username', 'has-value': form.username }">
                <label>设置账号</label>
                <input
                  v-model="form.username"
                  type="text"
                  placeholder="3–30位字母、数字或手机号"
                  required
                  @focus="focusedField = 'username'"
                  @blur="focusedField = null"
                />
              </div>

              <div class="input-group" :class="{ 'is-focused': focusedField === 'nickname', 'has-value': form.nickname }">
                <label>姓名 / 昵称（可选）</label>
                <input
                  v-model="form.nickname"
                  type="text"
                  placeholder="如：张三"
                  @focus="focusedField = 'nickname'"
                  @blur="focusedField = null"
                />
              </div>
            </div>

            <div class="input-group" :class="{ 'is-focused': focusedField === 'password', 'has-value': form.password }">
              <label>设置密码</label>
              <input
                v-model="form.password"
                :type="showPassword ? 'text' : 'password'"
                placeholder="至少 8 位，需含大小写字母与数字"
                required
                @focus="focusedField = 'password'"
                @blur="focusedField = null"
              />
              <button type="button" class="password-toggle" @click="showPassword = !showPassword">
                <svg v-if="showPassword" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24M1 1l22 22" /></svg>
                <svg v-else width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" /><circle cx="12" cy="12" r="3" /></svg>
              </button>
              <p class="field-hint">8–100 位，须同时包含大写字母、小写字母和数字（如 Zhang123）</p>
            </div>

            <div class="input-group" :class="{ 'is-focused': focusedField === 'confirmPassword', 'has-value': form.confirmPassword }">
              <label>确认密码</label>
              <input
                v-model="form.confirmPassword"
                :type="showPassword ? 'text' : 'password'"
                placeholder="再次输入密码"
                required
                @focus="focusedField = 'confirmPassword'"
                @blur="focusedField = null"
              />
            </div>

            <button type="submit" class="submit-btn" :class="{ 'is-loading': loading }" :disabled="loading">
              <span v-if="loading">正在创建...</span>
              <template v-else>
                <span>注 册</span>
                <span class="btn-arrow">→</span>
              </template>
            </button>

            <p v-if="errorMsg" class="error-banner">{{ errorMsg }}</p>
            <p v-if="successMsg" class="success-banner">{{ successMsg }}</p>

            <p class="terms-text">
              注册即表示您同意我们的
              <router-link to="/terms">服务条款</router-link>
              与
              <router-link to="/privacy">隐私政策</router-link>
            </p>
          </form>

          <p class="form-footer">
            已有账号？
            <router-link v-if="loginTo" :to="loginTo">立即登录</router-link>
            <button v-else type="button" class="footer-switch-btn" @click="emit('switch')">立即登录</button>
          </p>
        </div>
      </main>
    </div>
  </div>
</template>

<style scoped>
/* ═══════════════════════════════════════════════════════════
   RegisterForm — 归源注册表单（Yohaku 纸面留白风格）
   ═══════════════════════════════════════════════════════════ */

.auth-stage {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  padding: 24px;
}

.login-panel {
  display: flex;
  max-width: 960px;
  width: 100%;
  min-height: 610px;
  background: var(--color-card-fill);
  border-radius: var(--radius-2xl);
  box-shadow: var(--shadow-whisper);
  border: 1px solid var(--color-card-stroke);
  overflow: hidden;
}

.brand-section {
  flex: 1;
  position: relative;
  padding: 48px 40px;
  background: var(--color-neutral-2);
  border-right: 1px solid var(--color-neutral-4);
  display: flex;
  align-items: center;
  overflow: hidden;
}

.brand-section::before {
  content: "";
  position: absolute;
  top: -30%;
  left: -20%;
  width: 140%;
  height: 160%;
  background: radial-gradient(ellipse at 60% 40%, var(--color-accent-muted) 0%, transparent 60%),
              radial-gradient(ellipse at 30% 70%, var(--bg-landing-vignette) 0%, transparent 50%);
  pointer-events: none;
}

.editorial-layout {
  position: relative;
  z-index: 1;
  width: 100%;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  min-height: 100%;
}

.layout-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
}

.logo-mark {
  display: flex;
  align-items: center;
  gap: 10px;
}

.logo-seal {
  width: 44px;
  height: 44px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--color-accent-gradient);
  color: var(--color-text-on-accent);
  font-family: var(--font-serif);
  font-size: var(--text-title-24);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-accent);
}

.logo-text {
  font-size: var(--text-label-12);
  font-weight: 500;
  letter-spacing: 0.12em;
  color: var(--color-neutral-7);
}

.layout-meta {
  font-size: var(--text-caption-10);
  letter-spacing: 0.08em;
  color: var(--color-neutral-6);
  font-weight: 500;
}

.layout-body {
  margin: auto 0;
  padding: 24px 0;
}

.hero-eyebrow {
  font-size: var(--text-caption-10);
  letter-spacing: 0.16em;
  color: var(--color-accent);
  font-weight: 500;
  margin-bottom: 8px;
}

.hero-title {
  font-family: var(--font-serif);
  font-size: clamp(30px, 4.5vw, 42px);
  font-weight: 500;
  color: var(--color-neutral-10);
  line-height: 1.15;
  margin: 0;
  letter-spacing: 0.03em;
}

.text-italic {
  font-style: oblique 10deg;
}

.text-gradient {
  background: var(--color-accent);
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  background-clip: text;
}

.hero-divider {
  width: 56px;
  height: 2px;
  background: var(--color-accent);
  border: none;
  margin: 20px 0;
  opacity: 0.4;
}

.hero-quote {
  font-size: var(--text-copy-14);
  color: var(--color-neutral-7);
  line-height: 1.8;
  max-width: 320px;
  font-style: oblique 10deg;
}

.layout-footer {
  display: flex;
  justify-content: space-between;
}

.footer-info {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.info-label {
  font-size: var(--text-caption-10);
  letter-spacing: 0.1em;
  color: var(--color-neutral-6);
  font-weight: 500;
}

.info-value {
  font-size: var(--text-label-12);
  color: var(--color-neutral-8);
  font-weight: 500;
}

.text-right {
  text-align: right;
}

.form-section {
  flex: 1;
  padding: 48px 48px;
  display: flex;
  align-items: center;
  background: var(--color-neutral-1);
  background-image:
    radial-gradient(ellipse at 80% 20%, var(--bg-landing-glow) 0%, transparent 50%);
}

:global([data-theme="dark"] .brand-section) {
  background: var(--color-neutral-2);
  border-right-color: rgba(255, 255, 255, 0.08);
}

:global([data-theme="dark"] .brand-section::before) {
  background: radial-gradient(ellipse at 60% 40%, rgba(67, 126, 235, 0.08) 0%, transparent 60%),
              radial-gradient(ellipse at 30% 70%, rgba(255, 255, 255, 0.03) 0%, transparent 50%);
}

:global([data-theme="dark"] .form-section) {
  background: var(--color-neutral-1);
  background-image:
    radial-gradient(ellipse at 80% 20%, rgba(67, 126, 235, 0.05) 0%, transparent 50%);
}

.form-wrapper {
  width: 100%;
  max-width: 380px;
  margin: 0 auto;
}

.form-header {
  margin-bottom: 28px;
}

.form-title {
  font-family: var(--font-serif);
  font-size: var(--text-title-24);
  font-weight: 500;
  color: var(--color-neutral-10);
  margin: 0 0 8px;
}

.form-title::before {
  content: "";
  display: block;
  width: 24px;
  height: 2px;
  background: var(--color-accent);
  opacity: 0.35;
  border-radius: 1px;
  margin-bottom: 14px;
}

.form-desc {
  font-size: var(--text-copy-14);
  color: var(--color-neutral-7);
  margin: 0;
  font-style: oblique 10deg;
}

.input-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}

.input-group {
  position: relative;
  margin-bottom: 20px;
}

.input-group label {
  display: block;
  font-size: var(--text-label-12);
  color: var(--color-neutral-6);
  font-weight: 500;
  letter-spacing: 0.04em;
  transition: color var(--duration-fast) var(--ease-breath);
}

.input-group.is-focused label {
  color: var(--color-accent);
}

.input-group input {
  width: 100%;
  padding: 12px 14px;
  font-size: var(--text-copy-14);
  color: var(--color-neutral-9);
  background: var(--color-neutral-2);
  border: 1px solid var(--color-neutral-3);
  outline: none;
  font-weight: 500;
  border-radius: var(--radius-md);
  margin-top: 6px;
  transition: border-color var(--duration-fast) var(--ease-breath),
              box-shadow var(--duration-fast) var(--ease-breath);
}

.input-group input::placeholder {
  color: var(--color-neutral-5);
  font-weight: 400;
  font-size: var(--text-label-12);
}

.input-group input:focus {
  border-color: var(--color-accent);
  box-shadow: 0 0 0 3px var(--color-accent-muted);
  background: var(--color-neutral-1);
}

.input-group input:-webkit-autofill {
  -webkit-box-shadow: 0 0 0 30px var(--color-neutral-2) inset !important;
  -webkit-text-fill-color: var(--color-neutral-9) !important;
}

.password-toggle {
  position: absolute;
  right: 12px;
  top: 35px;
  color: var(--color-neutral-6);
  padding: 4px;
  background: transparent;
  border: none;
  cursor: pointer;
  transition: color var(--duration-fast);
}

.password-toggle:hover {
  color: var(--color-neutral-9);
}

.field-hint {
  margin: 6px 0 0;
  font-size: var(--text-label-12);
  line-height: 1.45;
  color: var(--color-neutral-6);
}

.submit-btn {
  width: 100%;
  margin-top: 4px;
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 8px;
  padding: 14px;
  background: var(--color-accent-gradient);
  color: var(--color-text-on-accent);
  border: none;
  border-radius: var(--radius-lg);
  font-size: var(--text-copy-15);
  font-weight: 500;
  cursor: pointer;
  box-shadow: var(--shadow-accent);
  transition: filter var(--duration-fast) var(--ease-breath),
              transform var(--duration-fast) var(--ease-breath);
}

.submit-btn:hover {
  filter: brightness(1.08);
  transform: translateY(-1px);
}

.submit-btn:active {
  transform: translateY(0);
}

.submit-btn.is-loading {
  opacity: 0.7;
  cursor: not-allowed;
  filter: none;
  transform: none;
}

.btn-arrow {
  transition: transform var(--duration-fast) var(--ease-breath);
}

.submit-btn:hover .btn-arrow {
  transform: translateX(3px);
}

.error-banner {
  margin-top: 14px;
  padding: 12px 16px;
  background: var(--color-error-muted);
  border: 1px solid var(--color-error);
  border-radius: var(--radius-md);
  color: var(--color-error);
  font-size: var(--text-copy-14);
  font-weight: 500;
}

.success-banner {
  margin-top: 14px;
  padding: 12px 16px;
  background: var(--color-accent-muted);
  border: 1px solid var(--color-accent);
  border-radius: var(--radius-md);
  color: var(--color-accent);
  font-size: var(--text-copy-14);
  font-weight: 500;
}

.terms-text {
  margin: 16px 0 0;
  text-align: center;
  font-size: var(--text-label-12);
  color: var(--color-neutral-6);
}

.terms-text a {
  color: var(--color-neutral-8);
  text-decoration: underline;
  text-underline-offset: 2px;
}

.terms-text a:hover {
  color: var(--color-accent);
}

.form-footer {
  margin-top: 20px;
  text-align: center;
  font-size: var(--text-copy-14);
  color: var(--color-neutral-7);
}

.form-footer a,
.footer-switch-btn {
  color: var(--color-accent);
  text-decoration: none;
  font-weight: 500;
  background: transparent;
  border: none;
  padding: 0;
  font-size: inherit;
  cursor: pointer;
}

.form-footer a:hover,
.footer-switch-btn:hover {
  text-decoration: underline;
}

@media (max-width: 960px) {
  .login-panel {
    flex-direction: column;
    min-height: auto;
  }

  .brand-section {
    padding: 40px 32px;
    border-right: none;
    border-bottom: 1px solid var(--color-neutral-4);
  }

  .form-section {
    padding: 40px 32px;
  }

  .hero-title {
    font-size: var(--text-title-28);
  }
}

@media (max-width: 640px) {
  .auth-stage {
    padding: 12px;
  }

  .login-panel {
    border-radius: var(--radius-xl);
  }

  .brand-section,
  .form-section {
    padding: 28px 24px;
  }

  .input-row {
    grid-template-columns: 1fr;
    gap: 0;
  }
}
</style>
