<!-- src/features/export/ExportDialog.vue -->
<template>
  <BaseDialog
    :visible="modelValue"
    title="导出与分享"
    maxWidth="500px"
    @update:visible="emit('update:modelValue', $event)"
  >
    <template #header>
      <div class="flex flex-col gap-1">
        <h2 class="m-0 text-base font-semibold tracking-tight text-foreground">导出与分享</h2>
        <p class="m-0 text-xs leading-relaxed text-muted-foreground">
          选择格式与配色，将当前世系图保存为图片、矢量文件或离线网页
        </p>
      </div>
    </template>

    <div class="w-full space-y-4">
      <!-- Format Switcher -->
      <div class="grid grid-cols-4 gap-1 rounded-lg bg-muted p-1">
        <button
          v-for="tab in EXPORT_TABS"
          :key="tab.id"
          :class="tabClass(activeTab === tab.id)"
          type="button"
          @click="activeTab = tab.id"
        >
          <component :is="tab.icon" class="size-3.5 shrink-0" />
          <span>{{ tab.label }}</span>
        </button>
      </div>

      <!-- Concise Format Description -->
      <p class="m-0 border-b border-border/60 pb-3.5 text-xs leading-relaxed text-muted-foreground">
        {{ currentTabMeta.description }}
      </p>

      <!-- PNG-Specific Options -->
      <template v-if="activeTab === 'png'">
        <div
          v-if="isLargeGenealogy"
          class="scale-warning-card flex items-start gap-2.5 rounded-lg border border-border bg-muted/40 px-3 py-2.5"
        >
          <Info class="mt-0.5 size-4 shrink-0 text-foreground" aria-hidden="true" />
          <div class="flex flex-col gap-0.5">
            <div class="text-xs font-medium text-foreground">
              当前族谱规模较大{{ personCount ? `（共 ${personCount} 人）` : '' }}
            </div>
            <p class="m-0 text-xs leading-relaxed text-muted-foreground">
              整图幅面较宽，若需无限放大或专业印制，建议切换「<strong class="font-medium text-foreground">矢量 SVG</strong>」或「<strong class="font-medium text-foreground">导出 HTML</strong>」在浏览器中无级缩放。
            </p>
          </div>
        </div>

        <div class="space-y-2">
          <div class="flex items-center justify-between text-xs font-medium text-foreground">
            <span>导出清晰度</span>
            <span class="font-normal text-muted-foreground">按用途选择分辨率上限</span>
          </div>
          <div class="grid grid-cols-2 gap-2" role="radiogroup" aria-label="导出清晰度">
            <button
              type="button"
              :class="qualityCardClass(selectedQuality === 'hd')"
              role="radio"
              :aria-checked="selectedQuality === 'hd'"
              @click="selectedQuality = 'hd'"
            >
              <div class="flex items-center justify-between gap-2">
                <span class="text-xs font-semibold text-foreground">原画超清</span>
                <span class="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                  推荐
                </span>
              </div>
              <p class="m-0 text-[11px] leading-snug text-muted-foreground">
                最高 16K 渲染，放大查看细微字迹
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
                8K 适中体积，适合微信快速发送
              </p>
            </button>
          </div>
        </div>
      </template>

      <!-- Shared Theme Selector -->
      <div class="space-y-2">
        <div class="flex items-center justify-between text-xs font-medium text-foreground">
          <span>{{ currentTabMeta.themeLabel }}</span>
          <span class="font-normal text-muted-foreground">{{ currentTabMeta.themeHint }}</span>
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

      <!-- Offline HTML Password Option -->
      <div v-if="activeTab === 'share'" class="space-y-2 border-t border-border/60 pt-3.5">
        <div class="flex items-center justify-between text-xs font-medium text-foreground">
          <span>访问保护密码</span>
          <span class="font-normal text-muted-foreground">可选</span>
        </div>
        <div class="relative flex items-center">
          <Lock class="pointer-events-none absolute left-3 size-3.5 text-muted-foreground" />
          <Input
            v-model="sharePassword"
            type="password"
            placeholder="留空则不加密，直接打开"
            class="share-password-input h-9 pl-9 text-xs"
          />
        </div>
        <p class="m-0 text-[11px] leading-relaxed text-muted-foreground">
          设置密码后，打开该独立文件时需输入密码方可解密查看内容。
        </p>
        <div v-if="passwordStrength" class="flex items-center gap-2.5 pt-0.5">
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

      <!-- Primary Export Action -->
      <div class="pt-1">
        <BaseButton block variant="primary" :disabled="isProcessing" @click="triggerActiveExport">
          <component :is="currentTabMeta.actionIcon" class="size-4" />
          {{ isProcessing ? currentTabMeta.processingLabel : currentTabMeta.actionLabel }}
        </BaseButton>
      </div>
    </div>
  </BaseDialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Download, FileText, GitBranch, Globe, Image as ImageIcon, Info, Lock } from 'lucide-vue-next'
import BaseDialog from '../../components/BaseDialog.vue'
import BaseButton from '../../components/BaseButton.vue'
import { Input } from '@/components/ui/input'
import { THEME_PRESETS, type ThemeMode } from './exportTheme'
import type { PngExportQuality } from './publicationExport'
import { useUiStore } from '../../stores/ui'

type ExportTabId = 'png' | 'svg' | 'share' | 'pdf'

const EXPORT_TABS = [
  {
    id: 'png' as const,
    label: 'PNG 图片',
    icon: ImageIcon,
    description: '高清位图图片，适合微信群传阅或直接插入汇报文档。',
    themeLabel: '配色风格',
    themeHint: '应用于导出的位图',
    actionIcon: Download,
    actionLabel: '立即下载 PNG',
    processingLabel: '正在生成 PNG...',
  },
  {
    id: 'svg' as const,
    label: '矢量 SVG',
    icon: GitBranch,
    description: '无限无损缩放的矢量源件，适合专业排版、喷绘挂幅或长期归档。',
    themeLabel: '配色风格',
    themeHint: '应用于矢量画布与卡片',
    actionIcon: Download,
    actionLabel: '立即下载矢量 SVG',
    processingLabel: '正在生成 SVG...',
  },
  {
    id: 'share' as const,
    label: '导出 HTML',
    icon: Globe,
    description: '生成离线自包含网页，双击即可在浏览器中平移缩放与查阅人物详情。',
    themeLabel: '初始配色',
    themeHint: '打开后仍可在页面内切换',
    actionIcon: Globe,
    actionLabel: '生成离线 HTML',
    processingLabel: '正在生成 HTML...',
  },
  {
    id: 'pdf' as const,
    label: '导出 PDF',
    icon: FileText,
    description: '直接生成纯矢量 .pdf 文件，放大不失真，无需经过系统打印弹窗。',
    themeLabel: '配色风格',
    themeHint: '应用于 PDF 背景与文字',
    actionIcon: FileText,
    actionLabel: '导出无损矢量 PDF',
    processingLabel: '正在准备 PDF...',
  },
] as const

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

const activeTab = ref<ExportTabId>('png')
const sharePassword = ref('')
const selectedQuality = ref<PngExportQuality>('hd')

const currentTabMeta = computed(() => EXPORT_TABS.find(tab => tab.id === activeTab.value) ?? EXPORT_TABS[0])

const isLargeGenealogy = computed(() => {
  if (props.personCount && props.personCount > 50) return true
  if (props.layoutWidth && props.layoutWidth > 4500) return true
  return false
})

function tabClass(active: boolean) {
  return [
    'tab-btn inline-flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs whitespace-nowrap transition-colors cursor-pointer border-0',
    active
      ? 'active bg-background text-foreground font-semibold shadow-xs'
      : 'bg-transparent text-muted-foreground font-medium hover:text-foreground',
  ]
}

function qualityCardClass(active: boolean) {
  return [
    'quality-card flex flex-col gap-1 rounded-lg border p-3 text-left transition-colors cursor-pointer',
    active
      ? 'quality-card--active border-foreground bg-card ring-1 ring-foreground/15'
      : 'border-border bg-card hover:border-foreground/30',
  ]
}

function themePillClass(active: boolean) {
  return [
    'theme-pill-btn flex flex-col items-center gap-1.5 rounded-lg border px-1.5 py-2 transition-colors cursor-pointer',
    active
      ? 'theme-pill-btn--active border-foreground bg-card ring-1 ring-foreground/15'
      : 'border-border bg-card hover:border-foreground/30',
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
  return 'pure'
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

function triggerActiveExport() {
  if (activeTab.value === 'png') {
    emit('export-png', { theme: selectedTheme.value, quality: selectedQuality.value })
    return
  }
  if (activeTab.value === 'svg') {
    emit('export-svg', { theme: selectedTheme.value })
    return
  }
  if (activeTab.value === 'share') {
    emit('export-share-html', { password: sharePassword.value, theme: selectedTheme.value })
    return
  }
  emit('export-pdf', { theme: selectedTheme.value })
}
</script>
