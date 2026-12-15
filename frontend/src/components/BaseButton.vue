<script setup lang="ts">
/**
 * 归源 · 基础按钮（已统一迁移至 shadcn-vue Button）
 *
 * 保持原有 props / slots / 语义类名完全兼容，底层全部由 `@/components/ui/button` 驱动。
 */
import type { ButtonVariants } from '@/components/ui/button'
import { Loader2 } from 'lucide-vue-next'
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import { Button, buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'

const props = withDefaults(
  defineProps<{
    /** 视觉变体 */
    variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'warning' | 'success'
    /** 尺寸 */
    size?: 'sm' | 'md' | 'lg'
    /** 原生按钮类型；传入 to 时忽略 */
    type?: 'button' | 'submit' | 'reset'
    disabled?: boolean
    loading?: boolean
    /** 渲染为 router-link */
    to?: string
    /** 整块宽度 */
    block?: boolean
    /** 无障碍名称；图标按钮必须提供 */
    ariaLabel?: string
  }>(),
  {
    variant: 'secondary',
    size: 'md',
    type: 'button',
    disabled: false,
    loading: false,
    to: undefined,
    block: false,
    ariaLabel: undefined,
  },
)

const emit = defineEmits<{
  (event: 'click', payload: MouseEvent): void
}>()

const isDisabled = computed(() => props.disabled || props.loading)

const shadcnVariant = computed<ButtonVariants['variant']>(() => {
  switch (props.variant) {
    case 'primary':
      return 'default'
    case 'danger':
      return 'destructive'
    case 'warning':
      return 'warning'
    case 'success':
      return 'success'
    case 'ghost':
      return 'ghost'
    default:
      return 'secondary'
  }
})

const shadcnSize = computed<ButtonVariants['size']>(() => {
  if (props.size === 'sm') return 'sm'
  if (props.size === 'lg') return 'lg'
  return 'default'
})

const markerClasses = computed(() => [
  'base-btn',
  `base-btn--${props.variant}`,
  `base-btn--${props.size}`,
  props.block && 'base-btn--block flex w-full',
  props.loading && 'base-btn--loading',
])

function handleClick(event: MouseEvent) {
  if (isDisabled.value) {
    event.preventDefault()
    return
  }
  emit('click', event)
}
</script>

<template>
  <RouterLink
    v-if="to && !isDisabled"
    data-slot="button"
    :to="to"
    :class="cn(buttonVariants({ variant: shadcnVariant, size: shadcnSize }), markerClasses)"
    :aria-label="ariaLabel"
    @click="handleClick"
  >
    <Loader2 v-if="loading" class="size-3.5 animate-spin shrink-0" aria-hidden="true" />
    <slot />
  </RouterLink>

  <Button
    v-else
    :variant="shadcnVariant"
    :size="shadcnSize"
    :type="type"
    :disabled="isDisabled"
    :aria-label="ariaLabel"
    :aria-busy="loading || undefined"
    :class="cn(markerClasses)"
    @click="handleClick"
  >
    <Loader2 v-if="loading" class="size-3.5 animate-spin shrink-0" aria-hidden="true" />
    <slot />
  </Button>
</template>
