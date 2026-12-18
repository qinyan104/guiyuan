<script setup lang="ts">
import { User } from 'lucide-vue-next'
import { computed, ref, watch } from 'vue'
import { cn } from '@/lib/utils'
import { getAvatarLabel, getAvatarPaletteClass } from '../utils/avatar'

const props = withDefaults(
  defineProps<{
    src?: string
    name?: string
    /** 颜色哈希种子（推荐传入稳定 username/id，保证同一用户全站同色）；未传时自动使用 name */
    seed?: string
    size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl'
    /** 历史兼容属性，已不再覆盖人本哈希配色 */
    tone?: string
  }>(),
  {
    src: '',
    name: '',
    seed: '',
    size: 'sm',
    tone: '',
  },
)

const imgFailed = ref(false)

watch(
  () => props.src,
  () => {
    imgFailed.value = false
  },
)

const showImage = computed(() => Boolean(props.src?.trim()) && !imgFailed.value)
const labelInfo = computed(() => getAvatarLabel(props.name))
const paletteClass = computed(() => getAvatarPaletteClass(props.seed || props.name))

const sizeBoxClass = computed(() => {
  switch (props.size) {
    case 'xs':
      return 'size-6'
    case 'md':
      return 'size-9'
    case 'lg':
      return 'size-14'
    case 'xl':
      return 'size-20'
    default:
      return 'size-7'
  }
})

const textClass = computed(() => {
  const isTwoChars = labelInfo.value.text.length >= 2
  const isHanzi = labelInfo.value.isHanzi

  switch (props.size) {
    case 'xs':
      return isTwoChars ? (isHanzi ? 'text-[9px] tracking-tighter' : 'text-[10px] tracking-tight') : 'text-[11px]'
    case 'md':
      return isTwoChars ? 'text-xs tracking-tight' : 'text-sm'
    case 'lg':
      return isTwoChars ? 'text-base tracking-tight' : 'text-lg'
    case 'xl':
      return isTwoChars ? 'text-xl tracking-tight' : 'text-2xl'
    default:
      return isTwoChars ? (isHanzi ? 'text-[10px] tracking-tighter' : 'text-[11px] tracking-tight') : 'text-xs'
  }
})

const iconSizeClass = computed(() => {
  switch (props.size) {
    case 'xs':
      return 'size-3'
    case 'md':
      return 'size-4'
    case 'lg':
      return 'size-6'
    case 'xl':
      return 'size-8'
    default:
      return 'size-3.5'
  }
})
</script>

<template>
  <span
    data-slot="avatar"
    :class="cn(
      'user-avatar inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full ring-1 ring-inset select-none',
      sizeBoxClass,
      showImage ? 'bg-muted ring-border/80' : paletteClass,
    )"
  >
    <img
      v-if="showImage"
      :src="src"
      :alt="name || '用户头像'"
      class="size-full object-cover"
      @error="imgFailed = true"
    />
    <span v-else-if="labelInfo.text" :class="cn('font-medium leading-none', textClass)">
      {{ labelInfo.text }}
    </span>
    <User v-else :class="cn('opacity-70', iconSizeClass)" aria-hidden="true" />
  </span>
</template>
