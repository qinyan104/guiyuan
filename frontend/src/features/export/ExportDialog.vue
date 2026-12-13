<!-- src/features/export/ExportDialog.vue -->
<template>
  <div
    v-if="modelValue"
    class="export-dialog-backdrop"
    @click.self="$emit('update:modelValue', false)"
    @keydown.escape="$emit('update:modelValue', false)"
  >
    <div class="export-dialog panel-glass" role="dialog" aria-modal="true" aria-label="导出与分享">
      <header class="dialog-header">
        <div class="dialog-header__text">
          <h2 class="dialog-header__title">导出与分享</h2>
          <p class="dialog-header__desc">将当前世系图导出为图片、无损矢量图或独立离线网页</p>
        </div>
        <button
          class="close-btn"
          aria-label="关闭"
          type="button"
          @click="$emit('update:modelValue', false)"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
      </header>

      <div class="tabs">
        <button
          :class="['tab-btn', { active: activeTab === 'png' }]"
          type="button"
          @click="activeTab = 'png'"
        >
          <svg class="tab-btn__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
            <circle cx="8.5" cy="8.5" r="1.5" />
            <polyline points="21 15 16 10 5 21" />
          </svg>
          PNG 图片
        </button>
        <button
          :class="['tab-btn', { active: activeTab === 'svg' }]"
          type="button"
          @click="activeTab = 'svg'"
        >
          <svg class="tab-btn__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="6" cy="6" r="3" />
            <circle cx="18" cy="18" r="3" />
            <path d="M6 9v3a3 3 0 0 0 3 3h6" />
          </svg>
          矢量 SVG
        </button>
        <button
          :class="['tab-btn', { active: activeTab === 'share' }]"
          type="button"
          @click="activeTab = 'share'"
        >
          <svg class="tab-btn__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="12" cy="12" r="10" />
            <line x1="2" y1="12" x2="22" y2="12" />
            <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
          </svg>
          导出 HTML
        </button>
        <button
          :class="['tab-btn', { active: activeTab === 'pdf' }]"
          type="button"
          @click="activeTab = 'pdf'"
        >
          <svg class="tab-btn__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
            <polyline points="14 2 14 8 20 8" />
            <line x1="16" y1="13" x2="8" y2="13" />
            <line x1="16" y1="17" x2="8" y2="17" />
          </svg>
          导出 PDF
        </button>
      </div>

      <div v-if="activeTab === 'pdf'" class="tab-content">
        <div class="format-card">
          <div class="format-tags">
            <span class="format-tag">无损矢量 PDF</span>
            <span class="format-tag">无限放大清晰</span>
            <span class="format-tag">无多余页眉页脚</span>
          </div>
          <p class="description">
            直接生成并下载纯矢量 .pdf 文件（非打印弹窗、非位图截图），放大 1000% 依然字字锐利、线条清晰。
          </p>
        </div>

        <div class="options-group">
          <label class="field-label">
            <span>导出配色风格</span>
            <span class="field-label__extra">影响 PDF 背景与文字颜色</span>
          </label>
          <div class="theme-options-grid" role="radiogroup" aria-label="导出配色">
            <button
              v-for="preset in THEME_PRESETS"
              :key="preset.id"
              type="button"
              class="theme-pill-btn"
              :class="{ 'theme-pill-btn--active': selectedTheme === preset.id }"
              :title="preset.desc"
              role="radio"
              :aria-checked="selectedTheme === preset.id"
              @click="selectedTheme = preset.id"
            >
              <div class="theme-pill-swatch" :style="{ backgroundColor: preset.bgPreview }">
                <div class="theme-pill-card" :style="{ backgroundColor: preset.cardPreview }">
                  <span class="theme-pill-accent" :style="{ backgroundColor: preset.accentColor }"></span>
                </div>
              </div>
              <span class="theme-pill-name">{{ preset.name }}</span>
            </button>
          </div>
        </div>

        <div class="actions">
          <button class="btn btn--primary" :disabled="isProcessing" type="button" @click="emitExportPdf">
            <svg class="btn__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
              <polyline points="14 2 14 8 20 8" />
            </svg>
            {{ isProcessing ? '正在准备 PDF...' : '导出无损矢量 PDF' }}
          </button>
        </div>
      </div>

      <div v-if="activeTab === 'png'" class="tab-content">
        <div class="format-card">
          <div class="format-tags">
            <span class="format-tag">高清位图</span>
            <span class="format-tag">族人传阅</span>
            <span class="format-tag">插入文档</span>
          </div>
          <p class="description">导出为高分辨率 PNG 位图图片，便于直接发到微信群与族人交流，或插入汇报文档中快速预览。</p>
        </div>

        <div v-if="isLargeGenealogy" class="scale-warning-card">
          <div class="scale-warning-icon" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="16" x2="12" y2="12" />
              <line x1="12" y1="8" x2="12.01" y2="8" />
            </svg>
          </div>
          <div class="scale-warning-text">
            <div class="scale-warning-title">当前族谱规模较大{{ personCount ? `（共 ${personCount} 人）` : '' }}</div>
            <p class="scale-warning-desc">
              整图幅面极宽。若需获得<strong>无限放大永不模糊、专业印制</strong>的效果，强烈推荐切换上方「<strong>矢量 SVG</strong>」；或导出「<strong>导出 HTML</strong>」在手机/电脑浏览器中自由无级缩放。
            </p>
          </div>
        </div>

        <div class="options-group">
          <label class="field-label">
            <span>导出清晰度</span>
            <span class="field-label__extra">超清适合查阅字迹，便携适合微信快速发送</span>
          </label>
          <div class="quality-grid" role="radiogroup" aria-label="导出清晰度">
            <button
              type="button"
              class="quality-card"
              :class="{ 'quality-card--active': selectedQuality === 'hd' }"
              role="radio"
              :aria-checked="selectedQuality === 'hd'"
              @click="selectedQuality = 'hd'"
            >
              <div class="quality-card__header">
                <span class="quality-card__title">原画超清</span>
                <span class="quality-card__badge">推荐</span>
              </div>
              <p class="quality-card__desc">最高 16K 超宽画布渲染，放大看清卡片细微文字</p>
            </button>
            <button
              type="button"
              class="quality-card"
              :class="{ 'quality-card--active': selectedQuality === 'standard' }"
              role="radio"
              :aria-checked="selectedQuality === 'standard'"
              @click="selectedQuality = 'standard'"
            >
              <div class="quality-card__header">
                <span class="quality-card__title">便携传输</span>
              </div>
              <p class="quality-card__desc">8K 适中体积，便于微信等社群快速发送</p>
            </button>
          </div>
        </div>

        <div class="options-group">
          <label class="field-label">
            <span>配色风格</span>
            <span class="field-label__extra">导出所选格调的位图</span>
          </label>
          <div class="theme-options-grid" role="radiogroup" aria-label="导出配色">
            <button
              v-for="preset in THEME_PRESETS"
              :key="preset.id"
              type="button"
              class="theme-pill-btn"
              :class="{ 'theme-pill-btn--active': selectedTheme === preset.id }"
              :title="preset.desc"
              role="radio"
              :aria-checked="selectedTheme === preset.id"
              @click="selectedTheme = preset.id"
            >
              <div class="theme-pill-swatch" :style="{ backgroundColor: preset.bgPreview }">
                <div class="theme-pill-card" :style="{ backgroundColor: preset.cardPreview }">
                  <span class="theme-pill-accent" :style="{ backgroundColor: preset.accentColor }"></span>
                </div>
              </div>
              <span class="theme-pill-name">{{ preset.name }}</span>
            </button>
          </div>
        </div>

        <div class="actions">
          <button class="btn btn--primary" :disabled="isProcessing" type="button" @click="emitExportPng">
            <svg class="btn__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" y1="15" x2="12" y2="3" />
            </svg>
            {{ isProcessing ? '正在生成 PNG...' : '立即下载 PNG' }}
          </button>
        </div>
      </div>

      <div v-if="activeTab === 'svg'" class="tab-content">
        <div class="format-card">
          <div class="format-tags">
            <span class="format-tag">无限无损缩放</span>
            <span class="format-tag">专业出图印刷</span>
            <span class="format-tag">矢量几何源件</span>
          </div>
          <p class="description">导出为无限放大的标准 SVG 矢量文件。线条与文字永不模糊失真，适合专业排版、大型挂幅喷绘或作为原始数字档案备份。</p>
        </div>

        <div class="options-group">
          <label class="field-label">
            <span>配色风格</span>
            <span class="field-label__extra">矢量线条与背景色调</span>
          </label>
          <div class="theme-options-grid" role="radiogroup" aria-label="导出配色">
            <button
              v-for="preset in THEME_PRESETS"
              :key="preset.id"
              type="button"
              class="theme-pill-btn"
              :class="{ 'theme-pill-btn--active': selectedTheme === preset.id }"
              :title="preset.desc"
              role="radio"
              :aria-checked="selectedTheme === preset.id"
              @click="selectedTheme = preset.id"
            >
              <div class="theme-pill-swatch" :style="{ backgroundColor: preset.bgPreview }">
                <div class="theme-pill-card" :style="{ backgroundColor: preset.cardPreview }">
                  <span class="theme-pill-accent" :style="{ backgroundColor: preset.accentColor }"></span>
                </div>
              </div>
              <span class="theme-pill-name">{{ preset.name }}</span>
            </button>
          </div>
        </div>

        <div class="actions">
          <button class="btn btn--primary" :disabled="isProcessing" type="button" @click="emitExportSvg">
            <svg class="btn__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" y1="15" x2="12" y2="3" />
            </svg>
            {{ isProcessing ? '正在生成 SVG...' : '立即下载矢量 SVG' }}
          </button>
        </div>
      </div>

      <div v-if="activeTab === 'share'" class="tab-content">
        <div class="format-card">
          <div class="format-tags">
            <span class="format-tag">离线自包含</span>
            <span class="format-tag">交互平移缩放</span>
            <span class="format-tag">支持密码加密</span>
          </div>
          <p class="description">生成一个独立的 HTML 文件，无需网络或安装任何软件，族人只需双击即可在任何浏览器中平移、缩放与查阅交互式世系。</p>
        </div>

        <div class="options-group">
          <label class="field-label">
            <span>初始配色风格</span>
            <span class="field-label__extra">在导出 HTML 内也可随时切换</span>
          </label>
          <div class="theme-options-grid" role="radiogroup" aria-label="导出配色">
            <button
              v-for="preset in THEME_PRESETS"
              :key="preset.id"
              type="button"
              class="theme-pill-btn"
              :class="{ 'theme-pill-btn--active': selectedTheme === preset.id }"
              :title="preset.desc"
              role="radio"
              :aria-checked="selectedTheme === preset.id"
              @click="selectedTheme = preset.id"
            >
              <div class="theme-pill-swatch" :style="{ backgroundColor: preset.bgPreview }">
                <div class="theme-pill-card" :style="{ backgroundColor: preset.cardPreview }">
                  <span class="theme-pill-accent" :style="{ backgroundColor: preset.accentColor }"></span>
                </div>
              </div>
              <span class="theme-pill-name">{{ preset.name }}</span>
            </button>
          </div>
        </div>

        <div class="options-group">
          <label class="field-label">
            <span>访问保护密码</span>
            <span class="field-label__extra">可选</span>
          </label>
          <div class="share-password-wrapper">
            <svg class="share-password-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
              <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
              <path d="M7 11V7a5 5 0 0 1 10 0v4" />
            </svg>
            <input
              v-model="sharePassword"
              type="password"
              placeholder="留空则不加密，直接打开"
              class="share-password-input"
            />
          </div>
          <p class="field-hint">设置密码后，打开该独立文件时须输入对应密码方可解密显示内容。</p>
          <div v-if="passwordStrength" class="strength-indicator">
            <div class="strength-bar">
              <div
                class="strength-fill"
                :style="{ width: passwordStrength.percent + '%', backgroundColor: passwordStrength.color }"
              ></div>
            </div>
            <span class="strength-label" :style="{ color: passwordStrength.color }">
              密码强度：{{ passwordStrength.label }}
            </span>
          </div>
        </div>

        <div class="actions">
          <button class="btn btn--primary" :disabled="isProcessing" type="button" @click="emitExportShareHtml">
            <svg class="btn__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="12" cy="12" r="10" />
              <line x1="2" y1="12" x2="22" y2="12" />
              <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
            </svg>
            {{ isProcessing ? '正在生成 HTML...' : '生成 HTML' }}
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { THEME_PRESETS, type ThemeMode } from './exportTheme'
import type { PngExportQuality } from './publicationExport'
import { useUiStore } from '../../stores/ui'

const props = defineProps<{
  modelValue: boolean
  isProcessing?: boolean
  personCount?: number
  layoutWidth?: number
  layoutHeight?: number
}>()

const emit = defineEmits<{
  (event: 'update:modelValue', value: boolean): void
  (event: 'export-png', payload: { theme: ThemeMode; quality: PngExportQuality }): void
  (event: 'export-svg', payload: { theme: ThemeMode }): void
  (event: 'export-share-html', payload: { password?: string; theme: ThemeMode }): void
  (event: 'export-pdf', payload: { theme: ThemeMode }): void
}>()

const activeTab = ref<'png' | 'svg' | 'share' | 'pdf'>('png')
const sharePassword = ref('')
const selectedQuality = ref<PngExportQuality>('hd')

const isLargeGenealogy = computed(() => {
  if (props.personCount && props.personCount > 50) return true
  if (props.layoutWidth && props.layoutWidth > 4500) return true
  return false
})

function getCurrentTheme(): ThemeMode {
  try {
    const uiStore = useUiStore()
    if (uiStore?.currentTheme) return uiStore.currentTheme
  } catch {
    // Store may be unavailable in isolated tests; fall back to DOM theme.
  }
  if (typeof document !== 'undefined') {
    const theme = document.documentElement.getAttribute('data-theme') as ThemeMode
    if (theme) return theme
  }
  return 'paper'
}

const selectedTheme = ref<ThemeMode>(getCurrentTheme())

watch(
  () => props.modelValue,
  visible => {
    if (visible) {
      selectedTheme.value = getCurrentTheme()
    }
  },
)

const passwordStrength = computed(() => {
  const pwd = sharePassword.value
  if (!pwd) return null

  let score = 0
  if (pwd.length >= 6) score++
  if (pwd.length >= 10) score++
  if (/[a-z]/.test(pwd) && /[A-Z]/.test(pwd)) score++
  if (/\d/.test(pwd)) score++
  if (/[^a-zA-Z0-9]/.test(pwd)) score++

  if (score <= 1) return { level: 'weak', label: '弱', color: 'var(--color-error, #d9383a)', percent: 25 }
  if (score <= 2) return { level: 'fair', label: '一般', color: 'var(--color-warning, #e67e22)', percent: 50 }
  if (score <= 3) return { level: 'medium', label: '中等', color: 'var(--color-warning, #2e7d32)', percent: 75 }
  return { level: 'strong', label: '强', color: 'var(--color-success, #1b8a4b)', percent: 100 }
})

function emitExportPng() {
  emit('export-png', { theme: selectedTheme.value, quality: selectedQuality.value })
}

function emitExportSvg() {
  emit('export-svg', { theme: selectedTheme.value })
}

function emitExportShareHtml() {
  emit('export-share-html', { password: sharePassword.value, theme: selectedTheme.value })
}

function emitExportPdf() {
  emit('export-pdf', { theme: selectedTheme.value })
}
</script>

<style scoped>
.export-dialog-backdrop {
  position: fixed;
  inset: 0;
  background: var(--scrim-bg, rgba(8, 10, 16, 0.45));
  backdrop-filter: blur(5px);
  -webkit-backdrop-filter: blur(5px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: var(--z-modal);
  animation: fadeIn var(--duration-fast) ease-out;
}

.export-dialog {
  position: relative;
  width: 100%;
  max-width: 490px;
  margin: 16px;
  padding: 24px 28px 28px;
  background: var(--color-neutral-1);
  border: 1px solid var(--line-soft, rgba(122, 95, 65, 0.16));
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-modal);
  animation: slideUp var(--duration-normal) cubic-bezier(0.16, 1, 0.3, 1);
  box-sizing: border-box;
}

.dialog-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 20px;
}

.dialog-header__text {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.dialog-header__title {
  margin: 0;
  font-family: var(--font-serif);
  font-size: 16.1px;
  font-weight: 600;
  color: var(--text-main, var(--color-neutral-9));
  letter-spacing: 0.02em;
}

.dialog-header__desc {
  margin: 0;
  font-size: 11.2px;
  color: var(--text-soft, var(--color-neutral-6));
  line-height: 1.4;
}

.close-btn {
  width: 30px;
  height: 30px;
  border-radius: var(--radius-md);
  background: transparent;
  border: 1px solid transparent;
  color: var(--text-soft, var(--color-neutral-6));
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all var(--duration-fast) ease;
  flex-shrink: 0;
  margin-top: -2px;
  margin-right: -4px;
}

.close-btn:hover {
  background: var(--color-neutral-3);
  border-color: var(--color-card-stroke);
  color: var(--text-main, var(--color-neutral-9));
}

.tabs {
  display: flex;
  gap: 4px;
  margin-bottom: 20px;
  background: var(--color-neutral-3);
  border: 1px solid var(--color-card-stroke);
  border-radius: var(--radius-md);
  padding: 4px;
}

.tab-btn {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 8px 12px;
  border: none;
  background: transparent;
  border-radius: var(--radius-md);
  font-size: 12.5px;
  font-weight: 500;
  color: var(--text-sub, var(--color-neutral-7));
  cursor: pointer;
  transition: all var(--duration-fast) ease;
  white-space: nowrap;
}

.tab-btn__icon {
  width: 14px;
  height: 14px;
  opacity: 0.75;
  flex-shrink: 0;
}

.tab-btn:hover:not(.active) {
  color: var(--text-main, var(--color-neutral-9));
  background: rgba(255, 255, 255, 0.5);
}

.tab-btn.active {
  background: var(--bg-paper, var(--color-neutral-1));
  color: var(--text-main, var(--color-neutral-9));
  box-shadow: var(--shadow-float);
  font-weight: 600;
}

.tab-btn.active .tab-btn__icon {
  opacity: 1;
  stroke: var(--color-accent);
}

.tab-content {
  animation: fadeIn var(--duration-fast) ease-out;
}

.format-card {
  background: var(--color-neutral-2);
  border: 1px solid var(--color-card-stroke);
  border-radius: var(--radius-md);
  padding: 14px 16px;
  margin-bottom: 20px;
}

.format-tags {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
  margin-bottom: 8px;
}

.format-tag {
  font-size: 11px;
  font-weight: 500;
  padding: 2px 8px;
  border-radius: var(--radius-md);
  background: var(--bg-paper, var(--color-neutral-1));
  border: 1px solid var(--color-card-stroke);
  color: var(--text-sub, var(--color-neutral-7));
}

.description {
  margin: 0;
  font-size: 11.48px;
  color: var(--text-sub, var(--color-neutral-7));
  line-height: 1.6;
}

.scale-warning-card {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  background: var(--color-accent-muted);
  border: 1px solid var(--color-accent-muted);
  border-radius: var(--radius-md);
  padding: 10px 12px;
  margin-bottom: 20px;
}

.scale-warning-icon {
  color: var(--color-accent);
  flex-shrink: 0;
  margin-top: 1px;
}

.scale-warning-text {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.scale-warning-title {
  font-size: 12px;
  font-weight: 600;
  color: var(--text-main, var(--color-neutral-9));
}

.scale-warning-desc {
  font-size: 11.5px;
  color: var(--text-sub, var(--color-neutral-7));
  line-height: 1.45;
  margin: 0;
}

.scale-warning-desc strong {
  color: var(--color-accent);
}

.quality-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}

.quality-card {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 10px 12px;
  background: var(--bg-paper, var(--color-neutral-1));
  border: 1px solid var(--color-card-stroke);
  border-radius: var(--radius-md);
  cursor: pointer;
  text-align: left;
  transition: all var(--duration-fast) ease;
  outline: none;
  font-family: inherit;
}

.quality-card:hover {
  border-color: var(--line-soft, rgba(122, 95, 65, 0.28));
  transform: translateY(-1px);
}

.quality-card--active {
  border-color: var(--color-accent);
  background: var(--bg-paper, var(--color-neutral-1));
  box-shadow: 0 0 0 2px var(--color-accent-muted);
}

.quality-card__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.quality-card__title {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--text-main, var(--color-neutral-9));
}

.quality-card--active .quality-card__title {
  color: var(--color-accent);
}

.quality-card__badge {
  font-size: 10px;
  font-weight: 600;
  padding: 1px 6px;
  border-radius: var(--radius-sm);
  background: var(--color-accent-muted);
  color: var(--color-accent);
}

.quality-card__desc {
  font-size: 11px;
  color: var(--text-soft, var(--color-neutral-6));
  margin: 0;
  line-height: 1.35;
}

.options-group {
  margin-bottom: 20px;
}

.field-label {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 12px;
  font-weight: 500;
  color: var(--text-main, var(--color-neutral-9));
  margin-bottom: 8px;
}

.field-label__extra {
  font-size: 11px;
  color: var(--text-soft, var(--color-neutral-6));
}

.theme-options-grid {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 6px;
}

.theme-pill-btn {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 8px 4px 6px;
  background: var(--bg-paper, var(--color-neutral-1));
  border: 1px solid var(--color-card-stroke);
  border-radius: var(--radius-md);
  cursor: pointer;
  transition: all var(--duration-fast) ease;
  outline: none;
  font-family: inherit;
}

.theme-pill-btn:hover {
  border-color: var(--line-soft, rgba(122, 95, 65, 0.28));
  transform: translateY(-1px);
}

.theme-pill-btn--active {
  border-color: var(--color-accent);
  box-shadow: 0 0 0 2px var(--color-accent-muted);
}

.theme-pill-swatch {
  width: 32px;
  height: 20px;
  border-radius: var(--radius-sm);
  border: 1px solid rgba(0, 0, 0, 0.08);
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  box-shadow: inset 0 0 0 1px rgba(0, 0, 0, 0.03);
}

.theme-pill-card {
  width: 22px;
  height: 14px;
  border-radius: 2px;
  border: 1px solid rgba(0, 0, 0, 0.06);
  display: flex;
  align-items: center;
  justify-content: flex-end;
  padding-right: 4px;
  box-shadow: var(--shadow-float);
}

.theme-pill-accent {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  flex-shrink: 0;
}

.theme-pill-name {
  font-size: 11px;
  font-weight: 500;
  color: var(--text-main, var(--color-neutral-9));
  white-space: nowrap;
  line-height: 1.2;
}

.theme-pill-btn--active .theme-pill-name {
  font-weight: 600;
  color: var(--color-accent);
}

.share-password-wrapper {
  position: relative;
  display: flex;
  align-items: center;
}

.share-password-icon {
  position: absolute;
  left: 12px;
  width: 15px;
  height: 15px;
  color: var(--text-soft, var(--color-neutral-6));
  pointer-events: none;
}

.share-password-input {
  width: 100%;
  padding: 10px 14px 10px 40px;
  border-radius: var(--radius-md);
  border: 1px solid var(--line-soft, rgba(122, 95, 65, 0.18));
  background: var(--bg-paper, var(--color-neutral-1));
  color: var(--text-main, var(--color-neutral-9));
  font-size: 11.9px;
  outline: none;
  transition: border-color var(--duration-fast), box-shadow var(--duration-fast);
  box-sizing: border-box;
}

.share-password-input:focus {
  border-color: var(--color-accent);
  box-shadow: 0 0 0 3px rgba(114, 79, 46, 0.1);
}

.field-hint {
  font-size: 10.5px;
  color: var(--text-soft, var(--color-neutral-6));
  margin-top: 6px;
  margin-bottom: 0;
  line-height: 1.4;
}

.strength-indicator {
  margin-top: 10px;
  display: flex;
  align-items: center;
  gap: 10px;
}

.strength-bar {
  flex: 1;
  height: 4px;
  border-radius: 999px;
  background: var(--color-neutral-3);
  overflow: hidden;
}

.strength-fill {
  height: 100%;
  border-radius: 999px;
  transition: width var(--duration-slow) ease, background-color var(--duration-slow) ease;
}

.strength-label {
  font-size: 10.08px;
  font-weight: 500;
  white-space: nowrap;
}

.actions {
  margin-top: 20px;
}

.btn {
  width: 100%;
  padding: 12px 20px;
  border-radius: var(--radius-md);
  font-size: 13.5px;
  font-weight: 500;
  cursor: pointer;
  border: none;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  transition: transform var(--duration-fast) ease, box-shadow var(--duration-fast) ease, opacity var(--duration-fast) ease, background var(--duration-fast) ease;
  box-sizing: border-box;
}

.btn__icon {
  width: 16px;
  height: 16px;
  flex-shrink: 0;
}

.btn:active:not(:disabled) {
  transform: scale(0.98);
}

.btn--primary {
  background: var(--btn-primary-bg, var(--color-accent));
  color: var(--btn-primary-color, var(--color-text-on-accent));
  box-shadow: var(--shadow-float);
}

.btn--primary:hover:not(:disabled) {
  opacity: 0.93;
  box-shadow: var(--shadow-float);
}

.btn--primary:disabled {
  opacity: 0.45;
  cursor: not-allowed;
  box-shadow: none;
}

@keyframes fadeIn {
  from { opacity: 0; }
  to { opacity: 1; }
}

@keyframes slideUp {
  from { opacity: 0; transform: translateY(10px) scale(0.98); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}

@media (max-width: 480px) {
  .theme-options-grid {
    grid-template-columns: repeat(auto-fit, minmax(68px, 1fr));
  }
}

@media (prefers-reduced-motion) {
  *,
  *::before,
  *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
  }
}
</style>
