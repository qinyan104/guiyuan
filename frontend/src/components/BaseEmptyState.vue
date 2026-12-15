<script setup lang="ts">
/**
 * 归源 · 基础空状态（已统一迁移至 shadcn-vue 令牌体系）
 */
import { computed } from 'vue'
import AppIcon from './AppIcon.vue'
import type { IconName } from '../lib/icons'
import { cn } from '@/lib/utils'

const props = withDefaults(
  defineProps<{
    /** 图标名（见 lib/icons.ts）；传 seal 则渲染印章文字 */
    icon?: IconName
    /** 印章文字，传入后替代图标（用于整页空状态的品牌化表达） */
    seal?: string
    title: string
    description?: string
    /** 尺寸：sm 用于列表内嵌，md 用于面板，lg 用于整页 */
    size?: 'sm' | 'md' | 'lg'
    /** 虚线边框容器（用于搜索无结果等需要边界感的场景） */
    dashed?: boolean
  }>(),
  {
    icon: undefined,
    seal: undefined,
    description: undefined,
    size: 'md',
    dashed: false,
  },
)

const iconSize = computed(() => {
  if (props.size === 'sm') return 24
  if (props.size === 'lg') return 40
  return 32
})

const paddingClass = computed(() => {
  if (props.size === 'sm') return 'px-5 py-8'
  if (props.size === 'lg') return 'min-h-[320px] px-6 py-16'
  return 'px-6 py-12'
})
</script>

<template>
  <div
    :class="cn(
      'base-empty flex flex-col items-center justify-center gap-2 text-center text-muted-foreground',
      `base-empty--${size}`,
      paddingClass,
      dashed && 'base-empty--dashed rounded-xl border border-dashed border-border bg-card',
    )"
  >
    <div
      v-if="seal"
      class="base-empty__seal grid size-14 place-items-center rounded-xl bg-primary font-serif text-2xl font-semibold text-primary-foreground shadow-sm"
      aria-hidden="true"
    >
      {{ seal }}
    </div>
    <AppIcon v-else-if="icon" :name="icon" :size="iconSize" :stroke-width="1.5" class="base-empty__icon text-muted-foreground/45" />

    <p :class="cn('base-empty__title m-0 font-medium text-foreground', size === 'lg' ? 'font-serif text-xl' : 'text-[15px]')">
      {{ title }}
    </p>
    <p v-if="description" class="base-empty__desc m-0 max-w-[42ch] text-[13px] leading-relaxed text-muted-foreground">
      {{ description }}
    </p>

    <div v-if="$slots.default" class="base-empty__actions mt-3 flex flex-wrap justify-center gap-3">
      <slot />
    </div>
  </div>
</template>
