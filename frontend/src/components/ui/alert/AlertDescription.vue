<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { cn } from '@/lib/utils'

const props = defineProps<{
  class?: HTMLAttributes['class']
}>()
</script>

<template>
  <span data-slot="alert-description" :class="cn('flex-1 text-sm leading-snug', props.class)">
    <slot />
  </span>
</template>
