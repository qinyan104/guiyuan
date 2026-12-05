<script setup lang="ts">
/**
 * 归源 · 基础按钮
 *
 * 收敛全局 .btn / .btn--* 的视觉与无障碍语义。所有页面应优先使用本组件，
 * 而不是自行定义局部 .btn 样式块，以确保按钮的焦点环、禁用态、键盘行为一致。
 *
 * 注意：页面里确实需要差异化外观时，用 `variant` + `size` 组合表达，
 * 只有极特殊的场景才通过 class 覆盖。
 */
import { computed } from 'vue'
import { RouterLink } from 'vue-router'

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

const classes = computed(() => [
  'base-btn',
  `base-btn--${props.variant}`,
  `base-btn--${props.size}`,
  { 'base-btn--block': props.block, 'base-btn--loading': props.loading },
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
    :to="to"
    :class="classes"
    :aria-label="ariaLabel"
    @click="handleClick"
  >
    <span v-if="loading" class="base-btn__spinner" aria-hidden="true"></span>
    <slot />
  </RouterLink>

  <button
    v-else
    :type="type"
    :class="classes"
    :disabled="isDisabled"
    :aria-label="ariaLabel"
    :aria-busy="loading || undefined"
    @click="handleClick"
  >
    <span v-if="loading" class="base-btn__spinner" aria-hidden="true"></span>
    <slot />
  </button>
</template>

<style scoped>
.base-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  border-radius: var(--radius-md);
  border: 1px solid transparent;
  font-weight: 500;
  white-space: nowrap;
  user-select: none;
  cursor: pointer;
  text-decoration: none;
  transition:
    transform var(--duration-fast) var(--ease-breath),
    box-shadow var(--duration-fast) var(--ease-breath),
    background-color var(--duration-fast) var(--ease-breath),
    border-color var(--duration-fast) var(--ease-breath),
    color var(--duration-fast) var(--ease-breath);
}

.base-btn--sm {
  min-height: 30px;
  padding: 4px 12px;
  font-size: var(--text-label-12);
}

.base-btn--md {
  min-height: 36px;
  padding: 8px 20px;
  font-size: var(--text-copy-14);
}

.base-btn--lg {
  min-height: 44px;
  padding: 12px 24px;
  font-size: var(--text-copy-15);
}

.base-btn--block {
  display: flex;
  width: 100%;
}

.base-btn:active:not(:disabled) {
  transform: scale(0.97);
}

.base-btn:focus-visible {
  outline: 2px solid var(--color-accent);
  outline-offset: 2px;
  box-shadow: 0 0 0 3px var(--color-accent-muted);
}

.base-btn:disabled,
.base-btn--loading {
  opacity: var(--opacity-disabled);
  cursor: not-allowed;
  filter: none;
  box-shadow: none;
}

.base-btn--primary {
  background: var(--color-accent-gradient);
  color: var(--color-text-on-accent);
  box-shadow: var(--shadow-accent);
}

.base-btn--primary:hover:not(:disabled) {
  filter: brightness(1.08);
  box-shadow: 0 8px 24px var(--color-accent-muted);
}

.base-btn--secondary {
  background: var(--color-neutral-2);
  color: var(--color-neutral-9);
  border-color: var(--color-neutral-5);
}

.base-btn--secondary:hover:not(:disabled) {
  background: var(--color-neutral-3);
  border-color: var(--color-neutral-6);
  color: var(--color-neutral-10);
}

.base-btn--ghost {
  background: transparent;
  color: var(--color-neutral-7);
}

.base-btn--ghost:hover:not(:disabled) {
  background: var(--color-neutral-3);
  color: var(--color-neutral-10);
}

.base-btn--danger {
  background: var(--color-error);
  color: var(--color-text-on-accent);
}

.base-btn--danger:hover:not(:disabled) {
  filter: brightness(1.08);
  box-shadow: 0 8px 20px var(--color-error-ghost);
}

.base-btn--warning {
  background: var(--color-warning);
  color: var(--color-text-on-accent);
}

.base-btn--warning:hover:not(:disabled) {
  filter: brightness(1.08);
  box-shadow: 0 8px 20px var(--color-warning-ghost);
}

.base-btn--success {
  background: var(--color-success);
  color: var(--color-text-on-accent);
}

.base-btn--success:hover:not(:disabled) {
  filter: brightness(1.08);
  box-shadow: 0 8px 20px var(--color-success-ghost);
}

.base-btn__spinner {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  border: 2px solid currentColor;
  border-top-color: transparent;
  animation: base-btn-spin 0.7s linear infinite;
  flex-shrink: 0;
}

@keyframes base-btn-spin {
  to {
    transform: rotate(360deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .base-btn__spinner {
    animation-duration: 1.6s;
  }
}
</style>
