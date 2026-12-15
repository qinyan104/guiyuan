<script setup lang="ts">
import type { DialogTitleProps } from 'reka-ui'
import type { HTMLAttributes } from 'vue'
import { DialogTitle } from 'reka-ui'
import { cn } from '@/lib/utils'

const props = defineProps<DialogTitleProps & { class?: HTMLAttributes['class'] }>()
</script>

<template>
  <DialogTitle data-slot="sheet-title" :class="cn('font-serif text-lg font-medium text-foreground', props.class)">
    <slot />
  </DialogTitle>
</template>
