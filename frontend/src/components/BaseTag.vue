<script setup lang="ts">
/**
 * 归源 · 基础标签
 *
 * 收敛全局 .tag / .tag--* 与各页面零散的状态徽章。
 * 语义色统一走 design-tokens.css 中的 --color-{success|warning|error}-{bg|border|text}，
 * 不再允许组件自行拼写 rgba()。
 */
import { computed } from 'vue'

const props = withDefaults(
  defineProps<{
    variant?: 'neutral' | 'accent' | 'success' | 'warning' | 'error' | 'info'
    size?: 'sm' | 'md' | 'lg'
    /** 描边风格（默认是填充） */
    outlined?: boolean
    /** 胶囊形（角色、状态等成句标签） */
    pill?: boolean
  }>(),
  {
    variant: 'neutral',
    size: 'md',
    outlined: false,
    pill: false,
  },
)

const classes = computed(() => [
  'base-tag',
  `base-tag--${props.variant}`,
  `base-tag--${props.size}`,
  { 'base-tag--outlined': props.outlined, 'base-tag--pill': props.pill },
])
</script>

<template>
  <span :class="classes">
    <slot />
  </span>
</template>

<style scoped>
.base-tag {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border-radius: var(--radius-sm);
  border: 1px solid transparent;
  font-weight: 500;
  white-space: nowrap;
}

.base-tag--sm {
  padding: 1px 6px;
  font-size: var(--text-caption-10);
}

.base-tag--md {
  padding: 2px 8px;
  font-size: var(--text-label-12);
}

.base-tag--lg {
  padding: 4px 12px;
  font-size: var(--text-copy-13);
}

.base-tag--pill {
  border-radius: 999px;
}

.base-tag--neutral {
  background: var(--color-neutral-3);
  color: var(--color-neutral-8);
}

.base-tag--accent {
  background: var(--color-accent-muted);
  color: var(--color-accent);
}

.base-tag--success {
  background: var(--color-success-bg);
  color: var(--color-success-text);
  border-color: var(--color-success-border);
}

.base-tag--warning {
  background: var(--color-warning-bg);
  color: var(--color-warning-text);
  border-color: var(--color-warning-border);
}

.base-tag--error {
  background: var(--color-error-bg);
  color: var(--color-error-text);
  border-color: var(--color-error-border);
}

.base-tag--info {
  background: var(--color-info-muted);
  color: var(--color-info);
}

.base-tag--outlined {
  background: transparent;
}
</style>
