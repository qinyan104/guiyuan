<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { cn } from '@/lib/utils'

const props = defineProps<{
  class?: HTMLAttributes['class']
}>()
</script>

<template>
  <h3 data-slot="card-title" :class="cn('font-serif text-lg leading-snug font-medium tracking-tight text-foreground', props.class)">
    <slot />
  </h3>
</template>
