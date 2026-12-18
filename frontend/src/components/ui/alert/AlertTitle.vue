<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { cn } from '@/lib/utils'

const props = defineProps<{
  class?: HTMLAttributes['class']
}>()
</script>

<template>
  <strong data-slot="alert-title" :class="cn('font-semibold leading-none tracking-tight shrink-0', props.class)">
    <slot />
  </strong>
</template>
