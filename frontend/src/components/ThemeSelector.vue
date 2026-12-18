<script setup lang="ts">
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import { useUiStore, type ThemeMode } from '../stores/ui'

const uiStore = useUiStore()

function selectTheme(themeId: ThemeMode) {
  uiStore.setTheme(themeId)
}
</script>

<template>
  <div class="grid w-full grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
    <button
      v-for="preset in uiStore.THEME_PRESETS"
      :key="preset.id"
      data-slot="card"
      type="button"
      :aria-pressed="uiStore.currentTheme === preset.id"
      :class="cn(
        'theme-card flex cursor-pointer flex-col items-stretch rounded-xl border border-border bg-card p-3 text-left transition-colors duration-150 outline-none hover:border-foreground/30 focus-visible:ring-2 focus-visible:ring-ring/30',
        uiStore.currentTheme === preset.id && 'is-active border-foreground ring-1 ring-foreground/15',
      )"
      @click="selectTheme(preset.id)"
    >
      <div
        class="relative flex h-24 items-center justify-center overflow-hidden rounded-lg border border-black/5 p-3"
        :style="{ backgroundColor: preset.bgPreview }"
      >
        <div
          class="relative flex size-full flex-col gap-1.5 rounded-sm p-2.5 shadow-sm"
          :style="{ backgroundColor: preset.cardPreview }"
        >
          <div class="h-1.5 w-[45%] rounded-sm opacity-85" :style="{ backgroundColor: preset.textColor }" />
          <div class="h-1.5 w-[70%] rounded-sm opacity-45" :style="{ backgroundColor: preset.textColor }" />
          <div
            class="absolute right-2 bottom-2 size-[18px] rounded-full shadow-sm"
            :style="{ backgroundColor: preset.accentColor }"
          />
        </div>
      </div>

      <div class="mt-3 flex flex-col gap-1">
        <div class="flex items-center justify-between gap-2">
          <span class="text-sm font-medium text-foreground">{{ preset.name }}</span>
          <Badge v-if="uiStore.currentTheme === preset.id" variant="accent" size="sm">使用中</Badge>
        </div>
        <p class="m-0 text-xs leading-snug text-muted-foreground">{{ preset.desc }}</p>
      </div>
    </button>
  </div>
</template>
