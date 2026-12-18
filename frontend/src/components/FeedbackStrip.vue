<script setup lang="ts">
/**
 * FeedbackStrip — 极简状态反馈通知（支持内联条与画布悬浮 Toast 两种模式）
 */
import { computed, onBeforeUnmount, watch } from 'vue'
import { AlertCircle, AlertTriangle, CheckCircle2, Info, Loader2, X } from 'lucide-vue-next'
import { cn } from '@/lib/utils'

const props = withDefaults(
  defineProps<{
    errorMessage?: string
    statusMessage?: string
    warningMessage?: string
    infoMessage?: string
    /** 悬浮于顶部中央，不挤压下方画布布局 */
    floating?: boolean
    /** 成功/信息类提示自动关闭毫秒数（0 表示不自动关闭；错误、警告与进行中状态不自动关闭） */
    autoDismissMs?: number
  }>(),
  {
    errorMessage: '',
    statusMessage: '',
    warningMessage: '',
    infoMessage: '',
    floating: false,
    autoDismissMs: 0,
  },
)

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

const isProgress = computed(() => variant.value === 'success' && message.value.includes('正在'))

const labels: Record<Variant, string> = {
  success: '操作完成',
  error: '需要处理',
  warning: '请注意',
  info: '提示',
}

const variantLabel = computed(() => {
  if (!variant.value) return ''
  if (isProgress.value) return '处理中'
  return labels[variant.value]
})

let dismissTimer: ReturnType<typeof setTimeout> | null = null

function clearDismissTimer() {
  if (dismissTimer) {
    clearTimeout(dismissTimer)
    dismissTimer = null
  }
}

watch(
  [message, variant, isProgress, () => props.autoDismissMs],
  ([nextMessage, nextVariant, loading, delay]) => {
    clearDismissTimer()
    if (!nextMessage || !delay || delay <= 0) return
    if (loading || nextVariant === 'error' || nextVariant === 'warning') return
    dismissTimer = setTimeout(() => {
      emit('dismiss')
    }, delay)
  },
  { immediate: true },
)

onBeforeUnmount(clearDismissTimer)

function dismiss() {
  clearDismissTimer()
  emit('dismiss')
}
</script>

<template>
  <div
    v-if="message"
    role="alert"
    :class="cn(
      'feedback-strip flex items-center gap-2.5 border bg-card/95 text-foreground shadow-sm backdrop-blur-md',
      floating
        ? 'fixed top-14 left-1/2 z-50 w-auto max-w-[min(460px,calc(100vw-24px))] -translate-x-1/2 rounded-xl px-3.5 py-2 shadow-lg'
        : 'mb-4 w-full rounded-lg px-3.5 py-2.5',
      variant === 'error' && 'feedback-strip--error border-destructive/35',
      variant === 'warning' && 'feedback-strip--warning border-warning/35',
      variant === 'info' && 'feedback-strip--info border-border',
      variant === 'success' && 'border-border',
    )"
  >
    <Loader2
      v-if="isProgress"
      class="size-4 shrink-0 animate-spin text-muted-foreground"
      aria-hidden="true"
    />
    <AlertCircle
      v-else-if="variant === 'error'"
      class="size-4 shrink-0 text-destructive-strong"
      aria-hidden="true"
    />
    <AlertTriangle
      v-else-if="variant === 'warning'"
      class="size-4 shrink-0 text-warning-strong"
      aria-hidden="true"
    />
    <Info
      v-else-if="variant === 'info'"
      class="size-4 shrink-0 text-info"
      aria-hidden="true"
    />
    <CheckCircle2
      v-else
      class="size-4 shrink-0 text-success"
      aria-hidden="true"
    />

    <div class="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 gap-y-0.5 text-xs leading-snug">
      <span
        class="shrink-0 font-semibold"
        :class="
          variant === 'error'
            ? 'text-destructive-strong'
            : variant === 'warning'
              ? 'text-warning-strong'
              : 'text-foreground'
        "
      >
        {{ variantLabel }}
      </span>
      <span class="min-w-0 break-words text-muted-foreground">{{ message }}</span>
    </div>

    <button
      type="button"
      aria-label="关闭通知"
      class="inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      @click="dismiss"
    >
      <X class="size-3.5" />
    </button>
  </div>
</template>

<style scoped>
.feedback-strip {
  animation: feedback-enter var(--duration-fast) var(--ease-snap) both;
}

@keyframes feedback-enter {
  from {
    opacity: 0;
    transform: translateY(-6px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}
</style>
