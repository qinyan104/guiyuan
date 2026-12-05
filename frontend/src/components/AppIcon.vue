<script setup lang="ts">
/**
 * 归源 · 统一图标
 *
 * 收敛散落在各组件里的内联 <svg>，统一线宽、尺寸、颜色继承与无障碍语义。
 *
 * 用法：
 *   <AppIcon name="download" />                      装饰性图标（aria-hidden）
 *   <AppIcon name="trash" label="删除人物" />         独立图标按钮（需可读名称）
 *
 * 约定：
 *   - 颜色一律 currentColor，跟随父级文字色
 *   - 默认 aria-hidden="true"，不打断读屏；仅在传 label 时暴露可读名称
 *   - 线宽默认 2（24 视口），大尺寸场景可传 stroke-width
 */
import { computed } from 'vue'
import { ICONS, type IconName } from '../lib/icons'

const props = withDefaults(
  defineProps<{
    name: IconName
    /** 像素尺寸，默认 16 */
    size?: number | string
    /** 线宽，默认 2 */
    strokeWidth?: number | string
    /** 可读名称。传入后图标不再 aria-hidden，用于仅含图标的按钮 */
    label?: string
  }>(),
  {
    size: 16,
    strokeWidth: 2,
    label: undefined,
  },
)

const body = computed(() => ICONS[props.name])
</script>

<!--
  v-html 的内容来自 lib/icons.ts 的只读字面量常量表，不是用户输入，
  因此不存在注入路径。eslint 规则在此处按预期豁免。
-->
<!-- eslint-disable vue/no-v-html -->
<template>
  <svg
    class="app-icon"
    :width="size"
    :height="size"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    :stroke-width="strokeWidth"
    stroke-linecap="round"
    stroke-linejoin="round"
    :aria-hidden="label ? undefined : 'true'"
    :role="label ? 'img' : undefined"
    :aria-label="label"
    v-html="body"
  />
</template>
<!-- eslint-enable vue/no-v-html -->

<style scoped>
.app-icon {
  display: inline-block;
  flex-shrink: 0;
  vertical-align: -0.125em;
}
</style>
