<script setup lang="ts">
import { RotateCcw, X } from 'lucide-vue-next'
import type { PublicationSettings } from '../types/family'

defineProps<{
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
    fontScale: 1,
    showCard: true,
    showBirth: true,
    showDeath: true,
    showAge: true,
    showNote: true,
    showStatus: true,
    showLineage: true,
    showPhoto: true,
  })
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
  const pct = ((value - min) / (max - min)) * 100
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

      <div class="min-h-0 flex-1 divide-y divide-border overflow-y-auto overscroll-contain px-4">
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

          <label class="lp-field flex cursor-pointer items-center justify-between gap-3 pt-0.5">
            <span class="text-xs text-foreground">卡片底色</span>
            <div class="flex items-center gap-2 rounded-md border border-border bg-background px-2 py-1">
              <input
                class="size-4 cursor-pointer rounded border-0 bg-transparent p-0"
                :value="settings.cardBackgroundColor"
                type="color"
                @input="updateSetting('cardBackgroundColor', readStringValue($event))"
              />
              <span class="font-mono text-[11px] font-medium tabular-nums text-muted-foreground">
                {{ settings.cardBackgroundColor.toUpperCase() }}
              </span>
            </div>
          </label>
        </div>

        <!-- 内容显示 -->
        <div class="grid gap-2 py-3.5">
          <p class="m-0 text-[11px] font-medium text-muted-foreground">内容显示</p>

          <label class="flex cursor-pointer select-none items-center justify-between rounded-md py-1.5 text-xs font-medium text-foreground transition-colors hover:text-foreground">
            <span>显示卡片框体</span>
            <span class="relative inline-flex shrink-0 items-center">
              <input
                class="sr-only"
                :checked="settings.showCard"
                type="checkbox"
                @change="updateSetting('showCard', readCheckedValue($event))"
              />
              <span
                class="block h-4.5 w-8 rounded-full transition-colors"
                :class="settings.showCard ? 'bg-primary' : 'bg-muted-foreground/30'"
              >
                <span
                  class="block size-3.5 translate-y-0.5 rounded-full bg-background shadow-xs transition-transform"
                  :class="settings.showCard ? 'translate-x-4' : 'translate-x-0.5'"
                />
              </span>
            </span>
          </label>

          <div
            class="grid grid-cols-2 gap-x-3 gap-y-1 py-0.5 transition-opacity"
            :class="!settings.showCard ? 'pointer-events-none opacity-40' : ''"
          >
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
                  :disabled="!settings.showCard"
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
