<!-- src/features/export/ExportDialog.vue -->
<template>
  <BaseDialog
    :visible="modelValue"
    title="导出与分享"
    maxWidth="510px"
    @update:visible="emit('update:modelValue', $event)"
  >
    <template #header>
      <div class="flex flex-col gap-1">
        <h2 class="m-0 text-base font-semibold tracking-tight text-foreground">导出与分享</h2>
        <p class="m-0 text-xs leading-relaxed text-muted-foreground">
          将当前世系图导出为图片、无损矢量图或独立离线网页
        </p>
      </div>
    </template>

    <div class="w-full space-y-5">
      <!-- Segmented Pill Tabs -->
      <div class="grid grid-cols-4 gap-1 rounded-full bg-muted p-1">
        <button
          :class="tabClass(activeTab === 'png')"
          type="button"
          @click="activeTab = 'png'"
        >
          <ImageIcon class="size-3.5 shrink-0" />
          <span>PNG 图片</span>
        </button>
        <button
          :class="tabClass(activeTab === 'svg')"
          type="button"
          @click="activeTab = 'svg'"
        >
          <GitBranch class="size-3.5 shrink-0" />
          <span>矢量 SVG</span>
        </button>
        <button
          :class="tabClass(activeTab === 'share')"
          type="button"
          @click="activeTab = 'share'"
        >
          <Globe class="size-3.5 shrink-0" />
          <span>导出 HTML</span>
        </button>
        <button
          :class="tabClass(activeTab === 'pdf')"
          type="button"
          @click="activeTab = 'pdf'"
        >
          <FileText class="size-3.5 shrink-0" />
          <span>导出 PDF</span>
        </button>
      </div>

      <!-- PDF Tab -->
      <div v-if="activeTab === 'pdf'" class="space-y-5">
        <div class="rounded-xl border border-border bg-muted/40 p-4">
          <div class="mb-2 flex flex-wrap gap-1.5">
            <BaseTag size="sm" outlined>无损矢量 PDF</BaseTag>
            <BaseTag size="sm" outlined>无限放大清晰</BaseTag>
            <BaseTag size="sm" outlined>无多余页眉页脚</BaseTag>
          </div>
          <p class="m-0 text-xs leading-relaxed text-muted-foreground">
            直接生成并下载纯矢量 .pdf 文件（非打印弹窗、非位图截图），放大 1000% 依然字字锐利、线条清晰。
          </p>
        </div>

        <div class="space-y-2.5">
          <div class="flex items-center justify-between text-xs font-medium text-foreground">
            <span>导出配色风格</span>
            <span class="font-normal text-muted-foreground">影响 PDF 背景与文字颜色</span>
          </div>
          <div class="grid grid-cols-5 gap-2" role="radiogroup" aria-label="导出配色">
            <button
              v-for="preset in THEME_PRESETS"
              :key="preset.id"
              type="button"
              :class="themePillClass(selectedTheme === preset.id)"
              :title="preset.desc"
              role="radio"
              :aria-checked="selectedTheme === preset.id"
              @click="selectedTheme = preset.id"
            >
              <div
                class="flex h-5 w-8 items-center justify-center overflow-hidden rounded border border-border/80"
                :style="{ backgroundColor: preset.bgPreview }"
              >
                <div
                  class="flex h-3.5 w-5.5 items-center justify-end rounded-[2px] border border-black/10 pr-1"
                  :style="{ backgroundColor: preset.cardPreview }"
                >
                  <span class="size-1.5 shrink-0 rounded-full" :style="{ backgroundColor: preset.accentColor }" />
                </div>
              </div>
              <span
                class="whitespace-nowrap text-[11px] leading-tight"
                :class="selectedTheme === preset.id ? 'font-semibold text-foreground' : 'font-medium text-muted-foreground'"
              >
                {{ preset.name }}
              </span>
            </button>
          </div>
        </div>

        <div class="pt-1">
          <BaseButton block variant="primary" :disabled="isProcessing" @click="emitExportPdf">
            <FileText class="size-4" />
            {{ isProcessing ? '正在准备 PDF...' : '导出无损矢量 PDF' }}
          </BaseButton>
        </div>
      </div>

      <!-- PNG Tab -->
      <div v-if="activeTab === 'png'" class="space-y-5">
        <div class="rounded-xl border border-border bg-muted/40 p-4">
          <div class="mb-2 flex flex-wrap gap-1.5">
            <BaseTag size="sm" outlined>高清位图</BaseTag>
            <BaseTag size="sm" outlined>族人传阅</BaseTag>
            <BaseTag size="sm" outlined>插入文档</BaseTag>
          </div>
          <p class="m-0 text-xs leading-relaxed text-muted-foreground">
            导出为高分辨率 PNG 位图图片，便于直接发到微信群与族人交流，或插入汇报文档中快速预览。
          </p>
        </div>

        <div
          v-if="isLargeGenealogy"
          class="scale-warning-card flex items-start gap-2.5 rounded-xl border border-border bg-muted/60 px-3.5 py-3"
        >
          <Info class="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
          <div class="flex flex-col gap-1">
            <div class="text-xs font-semibold text-foreground">
              当前族谱规模较大{{ personCount ? `（共 ${personCount} 人）` : '' }}
            </div>
            <p class="m-0 text-xs leading-relaxed text-muted-foreground">
              整图幅面极宽。若需获得<strong class="font-semibold text-foreground">无限放大永不模糊、专业印制</strong>的效果，强烈推荐切换上方「<strong class="font-semibold text-foreground">矢量 SVG</strong>」；或导出「<strong class="font-semibold text-foreground">导出 HTML</strong>」在手机/电脑浏览器中自由无级缩放。
            </p>
          </div>
        </div>

        <div class="space-y-2.5">
          <div class="flex items-center justify-between text-xs font-medium text-foreground">
            <span>导出清晰度</span>
            <span class="font-normal text-muted-foreground">超清适合查阅字迹，便携适合微信快速发送</span>
          </div>
          <div class="grid grid-cols-2 gap-2.5" role="radiogroup" aria-label="导出清晰度">
            <button
              type="button"
              :class="qualityCardClass(selectedQuality === 'hd')"
              role="radio"
              :aria-checked="selectedQuality === 'hd'"
              @click="selectedQuality = 'hd'"
            >
              <div class="flex items-center justify-between gap-2">
                <span class="text-xs font-semibold text-foreground">原画超清</span>
                <BaseTag size="sm" variant="accent">推荐</BaseTag>
              </div>
              <p class="m-0 text-[11px] leading-snug text-muted-foreground">
                最高 16K 超宽画布渲染，放大看清卡片细微文字
              </p>
            </button>
            <button
              type="button"
              :class="qualityCardClass(selectedQuality === 'standard')"
              role="radio"
              :aria-checked="selectedQuality === 'standard'"
              @click="selectedQuality = 'standard'"
            >
              <div class="flex items-center justify-between gap-2">
                <span class="text-xs font-semibold text-foreground">便携传输</span>
              </div>
              <p class="m-0 text-[11px] leading-snug text-muted-foreground">
                8K 适中体积，便于微信等社群快速发送
              </p>
            </button>
          </div>
        </div>

        <div class="space-y-2.5">
          <div class="flex items-center justify-between text-xs font-medium text-foreground">
            <span>配色风格</span>
            <span class="font-normal text-muted-foreground">导出所选格调的位图</span>
          </div>
          <div class="grid grid-cols-5 gap-2" role="radiogroup" aria-label="导出配色">
            <button
              v-for="preset in THEME_PRESETS"
              :key="preset.id"
              type="button"
              :class="themePillClass(selectedTheme === preset.id)"
              :title="preset.desc"
              role="radio"
              :aria-checked="selectedTheme === preset.id"
              @click="selectedTheme = preset.id"
            >
              <div
                class="flex h-5 w-8 items-center justify-center overflow-hidden rounded border border-border/80"
                :style="{ backgroundColor: preset.bgPreview }"
              >
                <div
                  class="flex h-3.5 w-5.5 items-center justify-end rounded-[2px] border border-black/10 pr-1"
                  :style="{ backgroundColor: preset.cardPreview }"
                >
                  <span class="size-1.5 shrink-0 rounded-full" :style="{ backgroundColor: preset.accentColor }" />
                </div>
              </div>
              <span
                class="whitespace-nowrap text-[11px] leading-tight"
                :class="selectedTheme === preset.id ? 'font-semibold text-foreground' : 'font-medium text-muted-foreground'"
              >
                {{ preset.name }}
              </span>
            </button>
          </div>
        </div>

        <div class="pt-1">
          <BaseButton block variant="primary" :disabled="isProcessing" @click="emitExportPng">
            <Download class="size-4" />
            {{ isProcessing ? '正在生成 PNG...' : '立即下载 PNG' }}
          </BaseButton>
        </div>
      </div>

      <!-- SVG Tab -->
      <div v-if="activeTab === 'svg'" class="space-y-5">
        <div class="rounded-xl border border-border bg-muted/40 p-4">
          <div class="mb-2 flex flex-wrap gap-1.5">
            <BaseTag size="sm" outlined>无限无损缩放</BaseTag>
            <BaseTag size="sm" outlined>专业出图印刷</BaseTag>
            <BaseTag size="sm" outlined>矢量几何源件</BaseTag>
          </div>
          <p class="m-0 text-xs leading-relaxed text-muted-foreground">
            导出为无限放大的标准 SVG 矢量文件。线条与文字永不模糊失真，适合专业排版、大型挂幅喷绘或作为原始数字档案备份。
          </p>
        </div>

        <div class="space-y-2.5">
          <div class="flex items-center justify-between text-xs font-medium text-foreground">
            <span>配色风格</span>
            <span class="font-normal text-muted-foreground">矢量线条与背景色调</span>
          </div>
          <div class="grid grid-cols-5 gap-2" role="radiogroup" aria-label="导出配色">
            <button
              v-for="preset in THEME_PRESETS"
              :key="preset.id"
              type="button"
              :class="themePillClass(selectedTheme === preset.id)"
              :title="preset.desc"
              role="radio"
              :aria-checked="selectedTheme === preset.id"
              @click="selectedTheme = preset.id"
            >
              <div
                class="flex h-5 w-8 items-center justify-center overflow-hidden rounded border border-border/80"
                :style="{ backgroundColor: preset.bgPreview }"
              >
                <div
                  class="flex h-3.5 w-5.5 items-center justify-end rounded-[2px] border border-black/10 pr-1"
                  :style="{ backgroundColor: preset.cardPreview }"
                >
                  <span class="size-1.5 shrink-0 rounded-full" :style="{ backgroundColor: preset.accentColor }" />
                </div>
              </div>
              <span
                class="whitespace-nowrap text-[11px] leading-tight"
                :class="selectedTheme === preset.id ? 'font-semibold text-foreground' : 'font-medium text-muted-foreground'"
              >
                {{ preset.name }}
              </span>
            </button>
          </div>
        </div>

        <div class="pt-1">
          <BaseButton block variant="primary" :disabled="isProcessing" @click="emitExportSvg">
            <Download class="size-4" />
            {{ isProcessing ? '正在生成 SVG...' : '立即下载矢量 SVG' }}
          </BaseButton>
        </div>
      </div>

      <!-- Share HTML Tab -->
      <div v-if="activeTab === 'share'" class="space-y-5">
        <div class="rounded-xl border border-border bg-muted/40 p-4">
          <div class="mb-2 flex flex-wrap gap-1.5">
            <BaseTag size="sm" outlined>离线自包含</BaseTag>
            <BaseTag size="sm" outlined>交互平移缩放</BaseTag>
            <BaseTag size="sm" outlined>支持密码加密</BaseTag>
          </div>
          <p class="m-0 text-xs leading-relaxed text-muted-foreground">
            生成一个独立的 HTML 文件，无需网络或安装任何软件，族人只需双击即可在任何浏览器中平移、缩放与查阅交互式世系。
          </p>
        </div>

        <div class="space-y-2.5">
          <div class="flex items-center justify-between text-xs font-medium text-foreground">
            <span>初始配色风格</span>
            <span class="font-normal text-muted-foreground">在导出 HTML 内也可随时切换</span>
          </div>
          <div class="grid grid-cols-5 gap-2" role="radiogroup" aria-label="导出配色">
            <button
              v-for="preset in THEME_PRESETS"
              :key="preset.id"
              type="button"
              :class="themePillClass(selectedTheme === preset.id)"
              :title="preset.desc"
              role="radio"
              :aria-checked="selectedTheme === preset.id"
              @click="selectedTheme = preset.id"
            >
              <div
                class="flex h-5 w-8 items-center justify-center overflow-hidden rounded border border-border/80"
                :style="{ backgroundColor: preset.bgPreview }"
              >
                <div
                  class="flex h-3.5 w-5.5 items-center justify-end rounded-[2px] border border-black/10 pr-1"
                  :style="{ backgroundColor: preset.cardPreview }"
                >
                  <span class="size-1.5 shrink-0 rounded-full" :style="{ backgroundColor: preset.accentColor }" />
                </div>
              </div>
              <span
                class="whitespace-nowrap text-[11px] leading-tight"
                :class="selectedTheme === preset.id ? 'font-semibold text-foreground' : 'font-medium text-muted-foreground'"
              >
                {{ preset.name }}
              </span>
            </button>
          </div>
        </div>

        <div class="space-y-2">
          <div class="flex items-center justify-between text-xs font-medium text-foreground">
            <span>访问保护密码</span>
            <span class="font-normal text-muted-foreground">可选</span>
          </div>
          <div class="relative flex items-center">
            <Lock class="pointer-events-none absolute left-3.5 size-4 text-muted-foreground" />
            <Input
              v-model="sharePassword"
              type="password"
              placeholder="留空则不加密，直接打开"
              class="share-password-input pl-10"
            />
          </div>
          <p class="m-0 text-[11px] leading-relaxed text-muted-foreground">
            设置密码后，打开该独立文件时须输入对应密码方可解密显示内容。
          </p>
          <div v-if="passwordStrength" class="flex items-center gap-2.5 pt-1">
            <div class="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
              <div
                class="h-full rounded-full transition-all duration-200"
                :style="{ width: passwordStrength.percent + '%', backgroundColor: passwordStrength.color }"
              />
            </div>
            <span class="text-[11px] font-medium" :style="{ color: passwordStrength.color }">
              密码强度：{{ passwordStrength.label }}
            </span>
          </div>
        </div>

        <div class="pt-1">
          <BaseButton block variant="primary" :disabled="isProcessing" @click="emitExportShareHtml">
            <Globe class="size-4" />
            {{ isProcessing ? '正在生成 HTML...' : '生成 HTML' }}
          </BaseButton>
        </div>
      </div>
    </div>
  </BaseDialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Download, FileText, GitBranch, Globe, Image as ImageIcon, Info, Lock } from 'lucide-vue-next'
import BaseDialog from '../../components/BaseDialog.vue'
import BaseButton from '../../components/BaseButton.vue'
import BaseTag from '../../components/BaseTag.vue'
import { Input } from '@/components/ui/input'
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

function tabClass(active: boolean) {
  return [
    'tab-btn inline-flex items-center justify-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs whitespace-nowrap transition-colors cursor-pointer border-0',
    active
      ? 'active bg-background text-foreground font-semibold shadow-xs'
      : 'bg-transparent text-muted-foreground font-medium hover:text-foreground',
  ]
}

function qualityCardClass(active: boolean) {
  return [
    'quality-card flex flex-col gap-1.5 rounded-xl border p-3 text-left transition-colors cursor-pointer',
    active
      ? 'quality-card--active border-primary bg-card ring-2 ring-primary/15'
      : 'border-border bg-card hover:border-foreground/25',
  ]
}

function themePillClass(active: boolean) {
  return [
    'theme-pill-btn flex flex-col items-center gap-1.5 rounded-xl border px-1.5 py-2 transition-colors cursor-pointer',
    active
      ? 'theme-pill-btn--active border-primary bg-card ring-2 ring-primary/15'
      : 'border-border bg-card hover:border-foreground/25',
  ]
}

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

  if (score <= 1) return { level: 'weak', label: '弱', color: 'var(--color-error)', percent: 25 }
  if (score <= 2) return { level: 'fair', label: '一般', color: 'var(--color-warning)', percent: 50 }
  if (score <= 3) return { level: 'medium', label: '中等', color: 'var(--color-warning)', percent: 75 }
  return { level: 'strong', label: '强', color: 'var(--color-success)', percent: 100 }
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
