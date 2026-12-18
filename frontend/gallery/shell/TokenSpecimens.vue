<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import tokensData from '../data/tokens.json'

/**
 * 令牌实物展台。
 *
 * 不写死任何色值：每个色卡/阴影/圆角的预览都直接用 var(--token) 渲染，
 * 并同时读出浏览器计算后的真实值 —— 这样「令牌声明的值」和「浏览器实际用的值」
 * 一眼能对上，也能当场看见失效的令牌（值读出来是空串）。
 *
 * 与 design-tokens.css 的单一事实来源关系：本页只读 gallery/data/tokens.json
 * （由 scripts/extract-components.mjs 从真实 CSS 生成），不手抄令牌名。
 */
interface TokenItem {
  name: string
  value: string
  compat: boolean
  group: string
}

const data = tokensData as unknown as {
  total: number
  groups: Array<{ id: string; label: string; items: TokenItem[] }>
  problems: Array<{ token: string; issue: string; detail: string }>
}

const openGroups = ref<Record<string, boolean>>({})
const computedCache = ref<Record<string, string>>({})

function readComputed() {
  const style = getComputedStyle(document.documentElement)
  const next: Record<string, string> = {}
  for (const group of data.groups) {
    for (const item of group.items) {
      next[item.name] = style.getPropertyValue(item.name).trim()
    }
  }
  computedCache.value = next
}

onMounted(readComputed)
defineExpose({ readComputed })

const groups = computed(() => data.groups)

function swatchStyle(item: TokenItem) {
  return { background: `var(${item.name})` }
}

function barStyle(item: TokenItem) {
  return { width: `var(${item.name})` }
}

function radiusStyle(item: TokenItem) {
  return { borderRadius: `var(${item.name})` }
}

function shadowStyle(item: TokenItem) {
  return { boxShadow: `var(${item.name})` }
}

function durationStyle(item: TokenItem) {
  return { transitionDuration: `var(${item.name})` }
}

function zStyle(item: TokenItem) {
  return { zIndex: `var(${item.name})` }
}

function liveValue(name: string): string {
  const value = computedCache.value[name]
  if (value === undefined) return '（待读取）'
  return value === '' ? '（无效 / 空值）' : value
}
</script>

<template>
  <section id="tokens" class="tokens">
    <header class="tokens__head">
      <h2>设计令牌实物</h2>
      <p class="muted">
        共 {{ data.total }} 个令牌，全部从 <code>src/styles/tokens/design-tokens.css</code> 解析而来。
        每格显示：预览 / 令牌名 / 声明值 / <strong>浏览器计算值</strong>。
      </p>
      <ul v-if="data.problems.length" class="tokens__problems">
        <li v-for="p in data.problems" :key="p.token">
          <strong>{{ p.token }}</strong> — {{ p.detail }}
        </li>
      </ul>
    </header>

    <div v-for="group in groups" :key="group.id" class="tokens__group">
      <button type="button" class="tokens__group-head" @click="openGroups[group.id] = !openGroups[group.id]">
        <span>{{ openGroups[group.id] ? '▾' : '▸' }} {{ group.label }}</span>
        <span class="muted">{{ group.items.length }}</span>
      </button>

      <div v-if="openGroups[group.id]" class="tokens__grid" :data-token-group="group.id">
        <div v-for="item in group.items" :key="item.name" class="token" :data-token="item.name">
          <div class="token__preview" :data-token-preview="item.name">
            <div v-if="group.id === 'color'" class="token__swatch" :style="swatchStyle(item)" />
            <div v-else-if="group.id === 'space'" class="token__bar-wrap">
              <div class="token__bar" :style="barStyle(item)" />
            </div>
            <div v-else-if="group.id === 'radius'" class="token__box" :style="radiusStyle(item)" />
            <div v-else-if="group.id === 'shadow'" class="token__shadow" :style="shadowStyle(item)" />
            <div v-else-if="group.id === 'duration'" class="token__box token__box--motion" :style="durationStyle(item)" />
            <div v-else-if="group.id === 'ease'" class="token__box token__box--motion" :style="{ transitionTimingFunction: `var(${item.name})` }" />
            <div v-else-if="group.id === 'z'" class="token__z" :style="zStyle(item)">z</div>
            <div v-else-if="group.id === 'type'" class="token__type" :style="{ fontFamily: `var(${item.name})` }">家谱 归源 Aa</div>
            <div v-else class="token__misc" :style="{ background: `var(${item.name})` }" />
          </div>
          <div class="token__meta">
            <code class="token__name">{{ item.name }}</code>
            <span class="token__value">{{ item.value }}</span>
            <span class="token__computed" :class="{ 'token__computed--bad': computedCache[item.name] === '' }">
              实取：{{ liveValue(item.name) }}
            </span>
            <span v-if="item.compat" class="chip chip--info">compat</span>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
