<script setup lang="ts">
/**
 * BrandMark — 归源品牌标识（青铜平切回纹）
 *
 * 自外一笔旋归中心方源：向内为万里寻根、归于本源，向外为世系绵延、代代生发。
 */
import { computed } from 'vue'
import { cn } from '@/lib/utils'

const props = withDefaults(
  defineProps<{
    size?: 'sm' | 'md' | 'lg' | 'xl'
    /** 是否带圆角方底块；false 时仅渲染纯矢量图形 */
    framed?: boolean
    /** 深色背景反白模式（白底黑纹） */
    inverted?: boolean
    /** 中心源点是否启用朱砂点睛 */
    accent?: boolean
  }>(),
  {
    size: 'md',
    framed: true,
    inverted: false,
    accent: false,
  },
)

const frameSizeClass = computed(() => {
  switch (props.size) {
    case 'sm':
      return 'size-7 rounded-xs'
    case 'lg':
      return 'size-10 rounded-xs'
    case 'xl':
      return 'size-12 rounded-xs'
    default:
      return 'size-8 rounded-xs'
  }
})

const svgSizeClass = computed(() => {
  switch (props.size) {
    case 'sm':
      return 'size-4.5'
    case 'lg':
      return 'size-6'
    case 'xl':
      return 'size-7'
    default:
      return 'size-5'
  }
})
</script>

<template>
  <span
    v-if="framed"
    :class="
      cn(
        'brand-mark inline-flex shrink-0 items-center justify-center select-none',
        frameSizeClass,
        inverted
          ? 'bg-zinc-50 text-zinc-950'
          : 'bg-primary text-primary-foreground',
      )
    "
    aria-hidden="true"
  >
    <svg viewBox="0 0 40 40" :class="svgSizeClass" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path
        d="M7.5 27.5V7.5H32.5V32.5H13.75V13.75H26.25V26.25H19.5"
        stroke="currentColor"
        stroke-width="3.1"
        stroke-linecap="butt"
        stroke-linejoin="miter"
      />
      <rect
        x="18"
        y="18"
        width="4"
        height="4"
        :fill="accent ? 'var(--color-book-vermilion)' : 'currentColor'"
      />
    </svg>
  </span>

  <svg
    v-else
    viewBox="0 0 40 40"
    :class="cn('brand-mark shrink-0', svgSizeClass)"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
  >
    <path
      d="M7.5 27.5V7.5H32.5V32.5H13.75V13.75H26.25V26.25H19.5"
      stroke="currentColor"
      stroke-width="3.1"
      stroke-linecap="butt"
      stroke-linejoin="miter"
    />
    <rect
      x="18"
      y="18"
      width="4"
      height="4"
      :fill="accent ? 'var(--color-book-vermilion)' : 'currentColor'"
    />
  </svg>
</template>
