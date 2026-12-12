<script setup lang="ts">
/**
 * 归源 · 基础空状态
 *
 * 统一空状态的视觉骨架（图标 + 标题 + 说明 + 可选操作），
 * 供新页面直接使用。现有页面各自的空状态暂不强制迁移 ——
 * 它们在列表内嵌 / 整页、图标 / 印章等场景上有意做了区分。
 *
 * 用法：
 *   <BaseEmptyState icon="users" title="暂无协作者" description="在上方搜索并邀请他人。" />
 *   <BaseEmptyState title="还没有族谱" description="...">
 *     <BaseButton variant="primary" @click="create">创建</BaseButton>
 *   </BaseEmptyState>
 */
import { computed } from 'vue'
import AppIcon from './AppIcon.vue'
import type { IconName } from '../lib/icons'

const props = withDefaults(
  defineProps<{
    /** 图标名（见 lib/icons.ts）；传 seal 则渲染印章文字 */
    icon?: IconName
    /** 印章文字，传入后替代图标（用于整页空状态的品牌化表达） */
    seal?: string
    title: string
    description?: string
    /** 尺寸：sm 用于列表内嵌，md 用于面板，lg 用于整页 */
    size?: 'sm' | 'md' | 'lg'
    /** 虚线边框容器（用于搜索无结果等需要边界感的场景） */
    dashed?: boolean
  }>(),
  {
    icon: undefined,
    seal: undefined,
    description: undefined,
    size: 'md',
    dashed: false,
  },
)

void props

const iconSize = computed(() => {
  if (props.size === 'sm') return 24
  if (props.size === 'lg') return 40
  return 32
})
</script>

<template>
  <div :class="['base-empty', `base-empty--${size}`, { 'base-empty--dashed': dashed }]">
    <div v-if="seal" class="base-empty__seal" aria-hidden="true">{{ seal }}</div>
    <AppIcon v-else-if="icon" :name="icon" :size="iconSize" :stroke-width="1.5" class="base-empty__icon" />

    <p class="base-empty__title">{{ title }}</p>
    <p v-if="description" class="base-empty__desc">{{ description }}</p>

    <div v-if="$slots.default" class="base-empty__actions">
      <slot />
    </div>
  </div>
</template>

<style scoped>
.base-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
  text-align: center;
  color: var(--color-neutral-7);
}

.base-empty--sm {
  padding: var(--space-8) var(--space-5);
}

.base-empty--md {
  padding: var(--space-12) var(--space-6);
}

.base-empty--lg {
  padding: var(--space-16) var(--space-6);
  min-height: 320px;
}

.base-empty--dashed {
  background: var(--color-card-fill);
  border: 1px dashed var(--color-card-stroke);
  border-radius: var(--radius-xl);
}

.base-empty__icon {
  color: var(--color-neutral-6);
  opacity: 0.4;
}

.base-empty__seal {
  display: grid;
  place-items: center;
  width: 56px;
  height: 56px;
  border-radius: var(--radius-lg);
  background: var(--color-accent-gradient);
  color: var(--color-text-on-accent);
  font-family: var(--font-serif);
  font-size: var(--text-title-24);
  font-weight: 600;
  box-shadow: var(--shadow-accent);
}

.base-empty__title {
  margin: 0;
  font-size: var(--text-copy-15);
  font-weight: 500;
  color: var(--color-neutral-9);
}

.base-empty--lg .base-empty__title {
  font-family: var(--font-serif);
  font-size: var(--text-title-20);
}

.base-empty__desc {
  margin: 0;
  max-width: 42ch;
  font-size: var(--text-copy-13);
  color: var(--color-neutral-7);
  line-height: var(--leading-copy);
}

.base-empty__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: var(--space-3);
  margin-top: var(--space-3);
}
</style>
