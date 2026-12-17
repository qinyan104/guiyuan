<script setup lang="ts">
import { computed, h, isVNode, nextTick, onErrorCaptured, onMounted, ref, type VNodeChild } from 'vue'
import { resolveComponent } from './registry'
import { recordProbe } from './report'

/**
 * 真实挂载探针。
 *
 * - 直接渲染 src/** 下的真实 SFC（不抄 markup）；
 * - 每个探针自带错误边界：一个组件崩了不会拖垮整页，且失败原因会进台账；
 * - 外层容器建立隔离上下文（contain + transform），让 position: fixed 的
 *   dialog / drawer 被约束在这一格里，而不是糊住整个画廊。
 */
const props = defineProps<{
  file: string
  viewId: string
  label: string
  componentProps?: Record<string, unknown>
  slots?: Record<string, () => VNodeChild>
  height?: number
  containerClass?: string
}>()

const failed = ref<string | null>(null)
const key = computed(() => `${props.file}#${props.label}`)
const component = computed(() => resolveComponent(props.file))

onErrorCaptured(error => {
  failed.value = error instanceof Error ? `${error.name}: ${error.message}` : String(error)
  recordProbe(key.value, props.viewId, 'error', failed.value)
  return false
})

/*
 * 只记录一次。
 * 之前这里写了 `watch(() => [props.componentProps, props.label], …, { deep: true })`，
 * 而 componentProps 是父组件每次渲染新建的对象 → watcher 每次都触发 → recordProbe 写
 * 响应式 Map → 父组件重渲染 → 又新建对象……形成持续的更新环。
 * 台账现在只在「挂载完成 / 捕获到错」两个时刻写，且写入是幂等的。
 */
onMounted(() => {
  if (!component.value) {
    recordProbe(key.value, props.viewId, 'error', `import.meta.glob 未收录 ${props.file}`)
    return
  }
  nextTick(() => {
    if (!failed.value) recordProbe(key.value, props.viewId, 'ok')
  })
})

/** 插槽内容可能是 VNode，也可能是纯字符串；统一成 VNode 交给组件 */
const SlotContent = (slotProps: { render: () => VNodeChild }) => {
  const out = slotProps.render()
  return isVNode(out) ? out : h('span', { class: 'probe__slot-text' }, String(out))
}

const style = computed(() => (props.height ? { height: `${props.height}px` } : undefined))
const stageClass = computed(() => ['probe__stage', props.containerClass])
</script>

<template>
  <div class="probe" :data-probe="file" :data-probe-label="label">
    <div v-if="failed" class="probe__error" :data-probe-state="'error'">
      <div class="probe__error-head">渲染失败</div>
      <pre class="probe__error-body">{{ failed }}</pre>
    </div>
    <div v-else-if="!component" class="probe__error" :data-probe-state="'missing'">
      <div class="probe__error-head">未找到组件</div>
      <pre class="probe__error-body">{{ file }}</pre>
    </div>
    <div v-else :class="stageClass" :style="style" :data-probe-state="'ok'">
      <Suspense>
        <component :is="component" v-bind="componentProps ?? {}">
          <template v-for="(render, name) in slots ?? {}" :key="name" #[name]>
            <SlotContent :render="render" />
          </template>
        </component>
        <template #fallback>
          <div class="probe__loading">异步加载中…</div>
        </template>
      </Suspense>
    </div>
  </div>
</template>
