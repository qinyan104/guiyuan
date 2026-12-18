<script setup lang="ts">
/**
 * 归源 · 基础标签（已统一迁移至 shadcn-vue Badge）
 */
import type { BadgeVariants } from '@/components/ui/badge'
import { computed } from 'vue'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'

const props = withDefaults(
  defineProps<{
    variant?: 'neutral' | 'accent' | 'success' | 'warning' | 'error' | 'info'
    size?: 'sm' | 'md' | 'lg'
    /** 描边风格（默认是填充） */
    outlined?: boolean
    /** 胶囊形（角色、状态等成句标签） */
    pill?: boolean
  }>(),
  {
    variant: 'neutral',
    size: 'md',
    outlined: false,
    pill: false,
  },
)

const shadcnVariant = computed<BadgeVariants['variant']>(() => {
  switch (props.variant) {
    case 'accent':
      return 'accent'
    case 'success':
      return 'success'
    case 'warning':
      return 'warning'
    case 'error':
      return 'destructive'
    case 'info':
      return 'info'
    default:
      return 'secondary'
  }
})
</script>

<template>
  <Badge
    :variant="shadcnVariant"
    :size="size"
    :class="cn(
      'base-tag',
      `base-tag--${variant}`,
      `base-tag--${size}`,
      outlined && 'base-tag--outlined bg-transparent',
      pill && 'base-tag--pill rounded-full',
    )"
  >
    <slot />
  </Badge>
</template>
