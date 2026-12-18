<script setup lang="ts">
import { Check, Palette } from 'lucide-vue-next'
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { useUiStore, type ThemeMode } from '../stores/ui'

const props = withDefaults(
  defineProps<{
    compact?: boolean
    placement?: 'bottom' | 'top'
    align?: 'right' | 'left'
  }>(),
  {
    compact: false,
    placement: 'bottom',
    align: 'right',
  },
)

const uiStore = useUiStore()
const isOpen = ref(false)
const dropdownRoot = ref<HTMLElement | null>(null)

function toggleMenu() {
  isOpen.value = !isOpen.value
}

function selectTheme(theme: ThemeMode) {
  uiStore.setTheme(theme)
  isOpen.value = false
}

function onClickOutside(e: MouseEvent) {
  if (isOpen.value && dropdownRoot.value && !dropdownRoot.value.contains(e.target as Node)) {
    isOpen.value = false
  }
}

onMounted(() => {
  document.addEventListener('click', onClickOutside, { capture: true })
})

onBeforeUnmount(() => {
  document.removeEventListener('click', onClickOutside, { capture: true })
})
</script>

<template>
  <div ref="dropdownRoot" class="relative inline-block" @keydown.esc="isOpen = false">
    <Button
      variant="ghost"
      :size="props.compact ? 'icon-sm' : 'icon'"
      type="button"
      :class="cn('dark-toggle rounded-md text-muted-foreground hover:text-foreground', props.compact ? 'size-7' : 'size-9')"
      aria-label="切换界面主题"
      :aria-expanded="isOpen"
      :title="'切换主题 (' + (uiStore.THEME_PRESETS.find(p => p.id === uiStore.currentTheme)?.name || '') + ')'"
      @click="toggleMenu"
    >
      <Palette :class="cn('transition-transform duration-200 hover:rotate-12', props.compact ? 'size-3.5' : 'size-[18px]')" />
    </Button>

    <Transition name="glass-pop">
      <div
        v-if="isOpen"
        :class="cn(
          'theme-popover absolute z-[9000] w-[184px] rounded-xl border border-border/80 bg-popover/95 p-2 text-popover-foreground shadow-lg backdrop-blur-xl',
          props.placement === 'top'
            ? 'bottom-[calc(100%+10px)] left-0 origin-bottom-left'
            : props.align === 'left'
              ? 'top-[calc(100%+8px)] left-0 origin-top-left'
              : 'top-[calc(100%+12px)] right-0 origin-top-right',
        )"
      >
        <div class="px-2.5 py-1.5 text-xs font-medium text-muted-foreground">切换主题</div>
        <div class="flex flex-col gap-1">
          <button
            v-for="preset in uiStore.THEME_PRESETS"
            :key="preset.id"
            data-slot="dropdown-menu-item"
            type="button"
            :aria-pressed="uiStore.currentTheme === preset.id"
            :class="cn(
              'theme-popover-item flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-[13px] text-foreground transition-colors outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring',
              uiStore.currentTheme === preset.id && 'is-active bg-primary/10 font-medium text-primary',
            )"
            @click="selectTheme(preset.id)"
          >
            <span
              class="size-3.5 shrink-0 rounded-full border border-border shadow-2xs"
              :style="{
                background: `linear-gradient(135deg, ${preset.bgPreview} 50%, ${preset.accentColor} 50%)`,
              }"
            />
            <span class="flex-1 truncate">{{ preset.name }}</span>
            <Check v-if="uiStore.currentTheme === preset.id" class="size-3.5 shrink-0 text-primary" />
          </button>
        </div>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.glass-pop-enter-active,
.glass-pop-leave-active {
  transition: opacity var(--duration-fast) var(--ease-breath), transform var(--duration-fast) var(--ease-breath);
}

.glass-pop-enter-from,
.glass-pop-leave-to {
  opacity: 0;
  transform: translateY(-4px) scale(0.96);
}
</style>
