<script setup lang="ts">
/**
 * FeedbackStrip — 统一反馈条组件（已统一迁移至 shadcn-vue Alert + Button）
 */
import type { AlertVariants } from '@/components/ui/alert'
import { computed } from 'vue'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

const props = defineProps<{
  errorMessage?: string
  statusMessage?: string
  warningMessage?: string
  infoMessage?: string
}>()

const emit = defineEmits<{
  dismiss: []
}>()

type Variant = 'success' | 'error' | 'warning' | 'info'

const variant = computed<Variant | null>(() => {
  if (props.errorMessage) return 'error'
  if (props.warningMessage) return 'warning'
  if (props.infoMessage) return 'info'
  if (props.statusMessage) return 'success'
  return null
})

const message = computed(
  () => props.errorMessage || props.warningMessage || props.infoMessage || props.statusMessage || '',
)

const labels: Record<Variant, string> = {
  success: '操作完成',
  error: '需要处理',
  warning: '请注意',
  info: '提示',
}

const variantLabel = computed(() => (variant.value ? labels[variant.value] : ''))

const alertVariant = computed<AlertVariants['variant']>(() => {
  if (variant.value === 'error') return 'destructive'
  if (variant.value === 'warning') return 'warning'
  if (variant.value === 'info') return 'info'
  return 'success'
})

function dismiss() {
  emit('dismiss')
}
</script>

<template>
  <Alert
    v-if="message"
    :variant="alertVariant"
    :class="cn(
      'feedback-strip mb-4 px-5 py-2.5',
      variant === 'error' && 'feedback-strip--error',
      variant === 'warning' && 'feedback-strip--warning',
      variant === 'info' && 'feedback-strip--info',
    )"
  >
    <AlertTitle>{{ variantLabel }}</AlertTitle>
    <AlertDescription>{{ message }}</AlertDescription>
    <Button
      type="button"
      variant="secondary"
      size="sm"
      class="h-7 shrink-0 px-2.5 text-xs"
      @click="dismiss"
    >
      关闭
    </Button>
  </Alert>
</template>
