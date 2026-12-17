<script setup lang="ts">
import type { SelectTriggerProps } from 'reka-ui'
import type { HTMLAttributes } from 'vue'
import { ChevronDown } from 'lucide-vue-next'
import { SelectIcon, SelectTrigger, useForwardProps } from 'reka-ui'
import { computed } from 'vue'
import { cn } from '@/lib/utils'

const props = withDefaults(
  defineProps<SelectTriggerProps & { class?: HTMLAttributes['class']; size?: 'sm' | 'default' }>(),
  {
    size: 'default',
    class: undefined,
  },
)

const delegatedProps = computed(() => {
  const { class: _, size: __, ...delegated } = props
  return delegated
})

const forwarded = useForwardProps(delegatedProps)
</script>

<template>
  <SelectTrigger
    data-slot="select-trigger"
    :data-size="size"
    v-bind="forwarded"
    :class="cn(
      'flex w-fit items-center justify-between gap-2 rounded-md border border-input bg-card px-3 py-1.5 text-sm text-foreground whitespace-nowrap shadow-none transition-[color,box-shadow,border-color] outline-none cursor-pointer data-[placeholder]:text-muted-foreground hover:border-ring/60 focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/15 disabled:cursor-not-allowed disabled:opacity-50 data-[size=default]:h-9 data-[size=sm]:h-8 data-[size=sm]:px-2.5 data-[size=sm]:text-xs',
      props.class,
    )"
  >
    <slot />
    <SelectIcon asChild>
      <ChevronDown class="size-3.5 shrink-0 opacity-60" />
    </SelectIcon>
  </SelectTrigger>
</template>
