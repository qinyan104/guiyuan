<script setup lang="ts">
import { RotateCcw, X } from 'lucide-vue-next'
import type { PublicationSettings } from '../types/family'

const props = defineProps<{
  open: boolean
  settings: PublicationSettings
}>()

const displayToggles = [
  ['showPhoto', '照片'],
  ['showNote', '注记'],
  ['showBirth', '生辰'],
  ['showDeath', '卒年'],
  ['showAge', '年龄'],
  ['showStatus', '状态'],
  ['showImperialSuccession', '继位红线'],
] as const

interface LayoutPreset {
  id: string
  label: string
  hint: string
  patch: Partial<PublicationSettings>
}

const layoutPresets: LayoutPreset[] = [
  {
    id: 'standard',
    label: '标准卡片',
    hint: '均衡展示照片与生卒信息',
    patch: {
      showCard: true,
      cardWidth: 158,
      cardRadius: 24,
      cardShadowOpacity: 18,
      cardBackgroundColor: '#F3F1EB',
      generationGap: 170,
      siblingGap: 88,
      partnerGap: 96,
      fontScale: 1,
      showBirth: true,
      showDeath: true,
      showAge: true,
      showNote: true,
      showStatus: true,
      showLineage: true,
      showImperialSuccession: true,
      showPhoto: true,
    },
  },
  {
    id: 'dense',
    label: '大族紧凑',
    hint: '收窄卡片与间距，适合百人以上大谱',
    patch: {
      showCard: true,
      cardWidth: 128,
      cardRadius: 12,
      cardShadowOpacity: 8,
      cardBackgroundColor: '#FFFFFF',
      generationGap: 110,
      siblingGap: 48,
      partnerGap: 56,
      fontScale: 0.86,
      showPhoto: false,
      showNote: false,
      showBirth: true,
      showDeath: true,
      showAge: false,
      showStatus: false,
      showLineage: true,
      showImperialSuccession: true,
    },
  },
  {
    id: 'print',
    label: '打印素雅',
    hint: '纯白无阴影，适合导出高清图与 PDF',
    patch: {
      showCard: true,
      cardWidth: 152,
      cardRadius: 8,
      cardShadowOpacity: 0,
      cardBackgroundColor: '#FFFFFF',
      generationGap: 140,
      siblingGap: 72,
      partnerGap: 80,
      fontScale: 0.96,
      showPhoto: true,
      showNote: true,
      showBirth: true,
      showDeath: true,
      showAge: true,
      showStatus: true,
      showLineage: true,
      showImperialSuccession: true,
    },
  },
  {
    id: 'compact',
    label: '纯文字竖排',
    hint: '传统垂丝吊线，高密度纵览全谱',
    patch: {
      showCard: false,
      generationGap: 130,
      siblingGap: 60,
      compactNameSize: 22,
      compactNameColor: '#1D1D1F',
      compactLineColor: '#B5A99A',
      showLineage: true,
      showImperialSuccession: true,
    },
  },
]

const cardBgSwatches = [
  { color: '#FFFFFF', label: '纯白' },
  { color: '#F3F1EB', label: '宣纸' },
  { color: '#FAF6EF', label: '暖米' },
  { color: '#F4F4F5', label: '素灰' },
  { color: '#F1F5F4', label: '青灰' },
] as const

const compactNameSwatches = [
  { color: '#1D1D1F', label: '墨黑' },
  { color: '#3F3F46', label: '炭灰' },
  { color: '#5C3A21', label: '古褐' },
  { color: '#1E3A5F', label: '黛蓝' },
] as const

const compactLineSwatches = [
  { color: '#B5A99A', label: '暖褐' },
  { color: '#A1A1AA', label: '浅灰' },
  { color: '#D4D4D8', label: '淡银' },
  { color: '#71717A', label: '深灰' },
] as const

const emit = defineEmits<{
  (event: 'close'): void
  (event: 'update-settings', patch: Partial<PublicationSettings>): void
}>()

function resetLayoutSettings() {
  emit('update-settings', {
    cardWidth: 158,
    cardRadius: 24,
    cardShadowOpacity: 18,
    cardBackgroundColor: '#F3F1EB',
    generationGap: 170,
    siblingGap: 88,
    partnerGap: 96,
    fontScale: 1,
    compactNameSize: 22,
    compactNameColor: '#1D1D1F',
    compactLineColor: '#B5A99A',
    showCard: true,
    showBirth: true,
    showDeath: true,
    showAge: true,
    showNote: true,
    showStatus: true,
    showLineage: true,
    showImperialSuccession: true,
    showPhoto: true,
  })
}

function applyPreset(preset: LayoutPreset) {
  emit('update-settings', { ...preset.patch })
}

function isPresetActive(preset: LayoutPreset): boolean {
  const entries = Object.entries(preset.patch) as [
    keyof PublicationSettings,
    PublicationSettings[keyof PublicationSettings],
  ][]
  return entries.every(([key, value]) => {
    const current = props.settings[key]
    if (typeof current === 'string' && typeof value === 'string') {
      return current.toUpperCase() === value.toUpperCase()
    }
    return current === value
  })
}

function isColorActive(current: string, target: string): boolean {
  return current.trim().toUpperCase() === target.toUpperCase()
}

function updateSetting<K extends keyof PublicationSettings>(key: K, value: PublicationSettings[K]) {
  emit('update-settings', { [key]: value } as Partial<PublicationSettings>)
}

function readNumericValue(event: Event): number {
  return Number((event.target as HTMLInputElement).value)
}

function readCheckedValue(event: Event): boolean {
  return (event.target as HTMLInputElement).checked
}

function readStringValue(event: Event): string {
  return (event.target as HTMLInputElement).value
}

function sliderFill(value: number, min: number, max: number): string {
  const clamped = Math.min(max, Math.max(min, value))
  const pct = ((clamped - min) / (max - min)) * 100
  return `${Math.round(pct)}%`
}
</script>

<template>
  <Transition name="float-panel">
    <section
      v-if="open"
      class="layout-panel absolute bottom-4 left-3 top-16 z-[24] flex w-[min(320px,calc(100%-24px))] flex-col overflow-hidden rounded-xl border border-border bg-card/95 shadow-lg backdrop-blur-md"
      @mousedown.stop
      @wheel.stop
    >
      <header class="flex shrink-0 items-center justify-between gap-2 border-b border-border px-4 py-3">
        <h2 class="m-0 text-sm font-semibold text-foreground">版式设置</h2>
        <div class="flex items-center gap-1">
          <button
            class="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border-0 bg-transparent px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            type="button"
            title="恢复为推荐的标准版式参数"
            @click="resetLayoutSettings"
          >
            <RotateCcw class="size-3" />
            <span>恢复默认</span>
          </button>
          <button
            class="floating-panel__close inline-flex size-7 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            type="button"
            aria-label="关闭"
            @click="$emit('close')"
          >
            <X class="size-4" />
          </button>
        </div>
      </header>

      <!-- Top Mode Switch & One-Click Presets -->
      <div class="shrink-0 space-y-3 border-b border-border bg-muted/20 px-4 py-3">
        <div class="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1" role="group" aria-label="显示模式">
          <button
            type="button"
            class="h-7 cursor-pointer rounded-md border-0 text-xs font-medium transition-all"
            :class="
              settings.showCard
                ? 'bg-card text-foreground shadow-2xs'
                : 'bg-transparent text-muted-foreground hover:text-foreground'
            "
            :aria-pressed="settings.showCard"
            @click="updateSetting('showCard', true)"
          >
            卡片模式
          </button>
          <button
            type="button"
            class="h-7 cursor-pointer rounded-md border-0 text-xs font-medium transition-all"
            :class="
              !settings.showCard
                ? 'bg-card text-foreground shadow-2xs'
                : 'bg-transparent text-muted-foreground hover:text-foreground'
            "
            :aria-pressed="!settings.showCard"
            @click="updateSetting('showCard', false)"
          >
            纯文字竖排
          </button>
        </div>

        <div class="space-y-1.5">
          <p class="m-0 text-[11px] font-medium text-muted-foreground">快捷预设</p>
          <div class="grid grid-cols-2 gap-1.5">
            <button
              v-for="preset in layoutPresets"
              :key="preset.id"
              type="button"
              class="h-7 cursor-pointer rounded-md border px-2 text-xs font-medium transition-colors"
              :class="
                isPresetActive(preset)
                  ? 'border-foreground bg-foreground text-background'
                  : 'border-border bg-card text-foreground hover:bg-accent'
              "
              :title="preset.hint"
              @click="applyPreset(preset)"
            >
              {{ preset.label }}
            </button>
          </div>
        </div>
      </div>

      <!-- Mode-Aware Controls -->
      <div class="min-h-0 flex-1 divide-y divide-border overflow-y-auto overscroll-contain px-4">
        <template v-if="settings.showCard">
          <!-- 尺寸与间距 -->
          <div class="grid gap-3 py-3.5">
            <p class="m-0 text-[11px] font-medium text-muted-foreground">尺寸与间距</p>

            <label class="lp-field grid cursor-default grid-cols-[1fr_auto] gap-x-3 gap-y-1.5">
              <span class="text-xs text-foreground">卡片宽度</span>
              <span class="text-right text-xs font-medium tabular-nums text-muted-foreground">
                {{ settings.cardWidth }}<small class="ml-0.5 text-[10px] font-normal">px</small>
              </span>
              <input
                class="lp-slider col-span-2"
                :value="settings.cardWidth"
                type="range"
                min="120"
                max="200"
                step="2"
                :style="{ '--lp-fill': sliderFill(settings.cardWidth, 120, 200) }"
                @input="updateSetting('cardWidth', readNumericValue($event))"
              />
            </label>

            <label class="lp-field grid cursor-default grid-cols-[1fr_auto] gap-x-3 gap-y-1.5">
              <span class="text-xs text-foreground">代际间距</span>
              <span class="text-right text-xs font-medium tabular-nums text-muted-foreground">
                {{ settings.generationGap }}<small class="ml-0.5 text-[10px] font-normal">px</small>
              </span>
              <input
                class="lp-slider col-span-2"
                :value="settings.generationGap"
                type="range"
                min="80"
                max="280"
                step="10"
                :style="{ '--lp-fill': sliderFill(settings.generationGap, 80, 280) }"
                @input="updateSetting('generationGap', readNumericValue($event))"
              />
            </label>

            <label class="lp-field grid cursor-default grid-cols-[1fr_auto] gap-x-3 gap-y-1.5">
              <span class="text-xs text-foreground">兄弟间距</span>
              <span class="text-right text-xs font-medium tabular-nums text-muted-foreground">
                {{ settings.siblingGap }}<small class="ml-0.5 text-[10px] font-normal">px</small>
              </span>
              <input
                class="lp-slider col-span-2"
                :value="settings.siblingGap"
                type="range"
                min="40"
                max="180"
                step="4"
                :style="{ '--lp-fill': sliderFill(settings.siblingGap, 40, 180) }"
                @input="updateSetting('siblingGap', readNumericValue($event))"
              />
            </label>

            <label class="lp-field grid cursor-default grid-cols-[1fr_auto] gap-x-3 gap-y-1.5">
              <span class="text-xs text-foreground">配偶间距</span>
              <span class="text-right text-xs font-medium tabular-nums text-muted-foreground">
                {{ settings.partnerGap }}<small class="ml-0.5 text-[10px] font-normal">px</small>
              </span>
              <input
                class="lp-slider col-span-2"
                :value="settings.partnerGap"
                type="range"
                min="32"
                max="160"
                step="4"
                :style="{ '--lp-fill': sliderFill(settings.partnerGap, 32, 160) }"
                @input="updateSetting('partnerGap', readNumericValue($event))"
              />
            </label>

            <label class="lp-field grid cursor-default grid-cols-[1fr_auto] gap-x-3 gap-y-1.5">
              <span class="text-xs text-foreground">字体倍率</span>
              <span class="text-right text-xs font-medium tabular-nums text-muted-foreground">
                {{ settings.fontScale.toFixed(2) }}<small class="ml-0.5 text-[10px] font-normal">x</small>
              </span>
              <input
                class="lp-slider col-span-2"
                :value="settings.fontScale"
                type="range"
                min="0.72"
                max="1.40"
                step="0.02"
                :style="{ '--lp-fill': sliderFill(settings.fontScale, 0.72, 1.4) }"
                @input="updateSetting('fontScale', readNumericValue($event))"
              />
            </label>
          </div>

          <!-- 卡片外观 -->
          <div class="grid gap-3 py-3.5">
            <p class="m-0 text-[11px] font-medium text-muted-foreground">卡片外观</p>

            <label class="lp-field grid cursor-default grid-cols-[1fr_auto] gap-x-3 gap-y-1.5">
              <span class="text-xs text-foreground">卡片圆角</span>
              <span class="text-right text-xs font-medium tabular-nums text-muted-foreground">
                {{ settings.cardRadius }}<small class="ml-0.5 text-[10px] font-normal">px</small>
              </span>
              <input
                class="lp-slider col-span-2"
                :value="settings.cardRadius"
                type="range"
                min="0"
                max="32"
                step="2"
                :style="{ '--lp-fill': sliderFill(settings.cardRadius, 0, 32) }"
                @input="updateSetting('cardRadius', readNumericValue($event))"
              />
            </label>

            <label class="lp-field grid cursor-default grid-cols-[1fr_auto] gap-x-3 gap-y-1.5">
              <span class="text-xs text-foreground">卡片阴影</span>
              <span class="text-right text-xs font-medium tabular-nums text-muted-foreground">
                {{ settings.cardShadowOpacity }}<small class="ml-0.5 text-[10px] font-normal">%</small>
              </span>
              <input
                class="lp-slider col-span-2"
                :value="settings.cardShadowOpacity"
                type="range"
                min="0"
                max="40"
                step="2"
                :style="{ '--lp-fill': sliderFill(settings.cardShadowOpacity, 0, 40) }"
                @input="updateSetting('cardShadowOpacity', readNumericValue($event))"
              />
            </label>

            <div class="lp-field flex flex-col gap-2 pt-0.5">
              <div class="flex items-center justify-between gap-2">
                <span class="text-xs text-foreground">卡片底色</span>
                <span class="font-mono text-[11px] tabular-nums text-muted-foreground">
                  {{ settings.cardBackgroundColor.toUpperCase() }}
                </span>
              </div>
              <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-1.5">
                  <button
                    v-for="swatch in cardBgSwatches"
                    :key="swatch.color"
                    type="button"
                    class="size-6 cursor-pointer rounded-full border border-border transition-transform hover:scale-105"
                    :class="isColorActive(settings.cardBackgroundColor, swatch.color) ? 'ring-2 ring-foreground ring-offset-2 ring-offset-card' : ''"
                    :style="{ backgroundColor: swatch.color }"
                    :title="`${swatch.label} (${swatch.color})`"
                    :aria-label="`卡片底色：${swatch.label}`"
                    @click="updateSetting('cardBackgroundColor', swatch.color)"
                  />
                </div>
                <label
                  class="inline-flex h-6 cursor-pointer items-center gap-1.5 rounded-md border border-border bg-background px-2 text-[11px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                  title="自定义卡片底色"
                >
                  <input
                    class="size-3.5 cursor-pointer rounded border-0 bg-transparent p-0"
                    :value="settings.cardBackgroundColor"
                    type="color"
                    aria-label="自定义卡片底色"
                    @input="updateSetting('cardBackgroundColor', readStringValue($event))"
                  />
                  <span>自选</span>
                </label>
              </div>
            </div>
          </div>

          <!-- 内容显示 -->
          <div class="grid gap-2 py-3.5">
            <p class="m-0 text-[11px] font-medium text-muted-foreground">内容显示</p>

            <div class="grid grid-cols-2 gap-x-3 gap-y-1 py-0.5">
              <label
                v-for="item in displayToggles"
                :key="item[0]"
                class="flex cursor-pointer select-none items-center justify-between rounded-md px-1.5 py-1.5 text-xs text-foreground transition-colors hover:bg-muted/60"
              >
                <span>{{ item[1] }}</span>
                <span class="relative inline-flex shrink-0 items-center">
                  <input
                    class="sr-only"
                    :checked="settings[item[0]]"
                    type="checkbox"
                    @change="updateSetting(item[0], readCheckedValue($event))"
                  />
                  <span
                    class="block h-4 w-7 rounded-full transition-colors"
                    :class="settings[item[0]] ? 'bg-primary' : 'bg-muted-foreground/30'"
                  >
                    <span
                      class="block size-3 translate-y-0.5 rounded-full bg-background shadow-xs transition-transform"
                      :class="settings[item[0]] ? 'translate-x-3.5' : 'translate-x-0.5'"
                    />
                  </span>
                </span>
              </label>
            </div>

            <label class="flex cursor-pointer select-none items-center justify-between border-t border-border/70 pt-2.5 pb-0.5 text-xs font-medium text-foreground">
              <span>显示世系标记</span>
              <span class="relative inline-flex shrink-0 items-center">
                <input
                  class="sr-only"
                  :checked="settings.showLineage"
                  type="checkbox"
                  @change="updateSetting('showLineage', readCheckedValue($event))"
                />
                <span
                  class="block h-4.5 w-8 rounded-full transition-colors"
                  :class="settings.showLineage ? 'bg-primary' : 'bg-muted-foreground/30'"
                >
                  <span
                    class="block size-3.5 translate-y-0.5 rounded-full bg-background shadow-xs transition-transform"
                    :class="settings.showLineage ? 'translate-x-4' : 'translate-x-0.5'"
                  />
                </span>
              </span>
            </label>
          </div>
        </template>

        <template v-else>
          <!-- 纯文字竖排：字形与色彩 -->
          <div class="grid gap-3 py-3.5">
            <p class="m-0 text-[11px] font-medium text-muted-foreground">竖排字形与色彩</p>

            <label class="lp-field grid cursor-default grid-cols-[1fr_auto] gap-x-3 gap-y-1.5">
              <span class="text-xs text-foreground">姓名字号</span>
              <span class="text-right text-xs font-medium tabular-nums text-muted-foreground">
                {{ settings.compactNameSize }}<small class="ml-0.5 text-[10px] font-normal">px</small>
              </span>
              <input
                class="lp-slider col-span-2"
                :value="settings.compactNameSize"
                type="range"
                min="14"
                max="32"
                step="1"
                :style="{ '--lp-fill': sliderFill(settings.compactNameSize, 14, 32) }"
                @input="updateSetting('compactNameSize', readNumericValue($event))"
              />
            </label>

            <div class="lp-field flex flex-col gap-2 pt-0.5">
              <div class="flex items-center justify-between gap-2">
                <span class="text-xs text-foreground">姓名颜色</span>
                <span class="font-mono text-[11px] tabular-nums text-muted-foreground">
                  {{ settings.compactNameColor.toUpperCase() }}
                </span>
              </div>
              <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-1.5">
                  <button
                    v-for="swatch in compactNameSwatches"
                    :key="swatch.color"
                    type="button"
                    class="size-6 cursor-pointer rounded-full border border-border transition-transform hover:scale-105"
                    :class="isColorActive(settings.compactNameColor, swatch.color) ? 'ring-2 ring-foreground ring-offset-2 ring-offset-card' : ''"
                    :style="{ backgroundColor: swatch.color }"
                    :title="`${swatch.label} (${swatch.color})`"
                    :aria-label="`姓名颜色：${swatch.label}`"
                    @click="updateSetting('compactNameColor', swatch.color)"
                  />
                </div>
                <label
                  class="inline-flex h-6 cursor-pointer items-center gap-1.5 rounded-md border border-border bg-background px-2 text-[11px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                  title="自定义姓名颜色"
                >
                  <input
                    class="size-3.5 cursor-pointer rounded border-0 bg-transparent p-0"
                    :value="settings.compactNameColor"
                    type="color"
                    aria-label="自定义姓名颜色"
                    @input="updateSetting('compactNameColor', readStringValue($event))"
                  />
                  <span>自选</span>
                </label>
              </div>
            </div>

            <div class="lp-field flex flex-col gap-2 pt-0.5">
              <div class="flex items-center justify-between gap-2">
                <span class="text-xs text-foreground">吊线颜色</span>
                <span class="font-mono text-[11px] tabular-nums text-muted-foreground">
                  {{ settings.compactLineColor.toUpperCase() }}
                </span>
              </div>
              <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-1.5">
                  <button
                    v-for="swatch in compactLineSwatches"
                    :key="swatch.color"
                    type="button"
                    class="size-6 cursor-pointer rounded-full border border-border transition-transform hover:scale-105"
                    :class="isColorActive(settings.compactLineColor, swatch.color) ? 'ring-2 ring-foreground ring-offset-2 ring-offset-card' : ''"
                    :style="{ backgroundColor: swatch.color }"
                    :title="`${swatch.label} (${swatch.color})`"
                    :aria-label="`吊线颜色：${swatch.label}`"
                    @click="updateSetting('compactLineColor', swatch.color)"
                  />
                </div>
                <label
                  class="inline-flex h-6 cursor-pointer items-center gap-1.5 rounded-md border border-border bg-background px-2 text-[11px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                  title="自定义吊线颜色"
                >
                  <input
                    class="size-3.5 cursor-pointer rounded border-0 bg-transparent p-0"
                    :value="settings.compactLineColor"
                    type="color"
                    aria-label="自定义吊线颜色"
                    @input="updateSetting('compactLineColor', readStringValue($event))"
                  />
                  <span>自选</span>
                </label>
              </div>
            </div>
          </div>

          <!-- 纯文字竖排：间距与标记 -->
          <div class="grid gap-3 py-3.5">
            <p class="m-0 text-[11px] font-medium text-muted-foreground">间距与标记</p>

            <label class="lp-field grid cursor-default grid-cols-[1fr_auto] gap-x-3 gap-y-1.5">
              <span class="text-xs text-foreground">代际间距</span>
              <span class="text-right text-xs font-medium tabular-nums text-muted-foreground">
                {{ settings.generationGap }}<small class="ml-0.5 text-[10px] font-normal">px</small>
              </span>
              <input
                class="lp-slider col-span-2"
                :value="settings.generationGap"
                type="range"
                min="80"
                max="280"
                step="10"
                :style="{ '--lp-fill': sliderFill(settings.generationGap, 80, 280) }"
                @input="updateSetting('generationGap', readNumericValue($event))"
              />
            </label>

            <label class="lp-field grid cursor-default grid-cols-[1fr_auto] gap-x-3 gap-y-1.5">
              <span class="text-xs text-foreground">兄弟间距</span>
              <span class="text-right text-xs font-medium tabular-nums text-muted-foreground">
                {{ settings.siblingGap }}<small class="ml-0.5 text-[10px] font-normal">px</small>
              </span>
              <input
                class="lp-slider col-span-2"
                :value="settings.siblingGap"
                type="range"
                min="40"
                max="180"
                step="4"
                :style="{ '--lp-fill': sliderFill(settings.siblingGap, 40, 180) }"
                @input="updateSetting('siblingGap', readNumericValue($event))"
              />
            </label>

            <label class="flex cursor-pointer select-none items-center justify-between pt-1 text-xs font-medium text-foreground">
              <span>显示世系标记</span>
              <span class="relative inline-flex shrink-0 items-center">
                <input
                  class="sr-only"
                  :checked="settings.showLineage"
                  type="checkbox"
                  @change="updateSetting('showLineage', readCheckedValue($event))"
                />
                <span
                  class="block h-4.5 w-8 rounded-full transition-colors"
                  :class="settings.showLineage ? 'bg-primary' : 'bg-muted-foreground/30'"
                >
                  <span
                    class="block size-3.5 translate-y-0.5 rounded-full bg-background shadow-xs transition-transform"
                    :class="settings.showLineage ? 'translate-x-4' : 'translate-x-0.5'"
                  />
                </span>
              </span>
            </label>
          </div>
        </template>
      </div>
    </section>
  </Transition>
</template>

<style scoped>
.lp-slider {
  -webkit-appearance: none;
  appearance: none;
  width: 100%;
  height: 4px;
  border-radius: 999px;
  background: linear-gradient(
    to right,
    var(--color-accent) 0%,
    var(--color-accent) var(--lp-fill, 50%),
    var(--color-neutral-3) var(--lp-fill, 50%),
    var(--color-neutral-3) 100%
  );
  outline: none;
  cursor: pointer;
}

.lp-slider::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: var(--color-neutral-1);
  border: 2px solid var(--color-accent);
  cursor: grab;
}

.lp-slider::-moz-range-thumb {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: var(--color-neutral-1);
  border: 2px solid var(--color-accent);
  cursor: grab;
}

.float-panel-enter-active,
.float-panel-leave-active {
  transition:
    opacity var(--duration-fast) ease,
    transform var(--duration-fast) ease;
}

.float-panel-enter-from,
.float-panel-leave-to {
  opacity: 0;
  transform: translateY(-8px) scale(0.98);
}
</style>
