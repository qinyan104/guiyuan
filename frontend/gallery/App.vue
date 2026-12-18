<script setup lang="ts">
import { computed, ref } from 'vue'
import ComponentCard from './shell/ComponentCard.vue'
import TokenSpecimens from './shell/TokenSpecimens.vue'
import { galleryData, rawValueCount, type ComponentItem } from './shell/contract'
import { reportVersion, summarize } from './shell/report'
import { expandAllMatrices, recycleOffscreen } from './shell/viewState'

/**
 * 画廊外壳：左侧分类导航 + 右侧文档流。
 *
 * 分类维度是「改造影响半径」（原子 → 浮层 → 表单 → 业务件 → 页面），
 * 不是文件夹分类 —— 目的是回答「改这一层会波及多少处」。
 */
const THEMES = ['paper', 'slate', 'pure', 'pine', 'dark']

const query = ref('')
const onlyId = new URLSearchParams(location.search).get('only')
const onlyProblems = ref(false)
const theme = ref(document.documentElement.dataset.theme ?? 'paper')
const tokensRef = ref<InstanceType<typeof TokenSpecimens> | null>(null)

function setTheme(next: string) {
  theme.value = next
  document.documentElement.dataset.theme = next
  tokensRef.value?.readComputed()
}

function matches(item: ComponentItem): boolean {
  if (onlyId && item.id !== onlyId) return false
  const q = query.value.trim().toLowerCase()
  if (q && !`${item.id} ${item.file}`.toLowerCase().includes(q)) return false
  if (!onlyProblems.value) return true
  return rawValueCount(item) > 0 || item.hardDeps.some(d => d.startsWith('required props')) || item.usedByCount === 0
}

const sections = computed(() =>
  galleryData.layers.map(layer => ({
    ...layer,
    items: layer.items
      .map(id => galleryData.items.find(i => i.id === id))
      .filter((i): i is ComponentItem => Boolean(i))
      .filter(matches),
  })),
)

const visibleCount = computed(() => sections.value.reduce((sum, s) => sum + s.items.length, 0))

const report = computed(() => {
  // 只在「挂载台账版本号」变化时重算，不去订阅整张 Map
  void reportVersion.value
  return summarize()
})

const counts = galleryData.counts

const n = (v: number) => new Intl.NumberFormat('zh-CN').format(v)
</script>

<template>
  <div class="shell">
    <aside class="nav">
      <div class="nav__brand">
        <span class="nav__seal">归</span>
        <div>
          <strong>组件画廊</strong>
          <div class="nav__sub">Component Gallery · v{{ galleryData.schemaVersion }}</div>
        </div>
      </div>

      <input v-model="query" class="nav__search" type="search" placeholder="搜索组件名 / 路径…" />

      <label class="nav__toggle">
        <input v-model="onlyProblems" type="checkbox" />
        只看需要改造的
      </label>

      <nav class="nav__list">
        <a class="nav__link nav__link--tokens" href="#tokens">◆ 设计令牌实物</a>
        <a v-for="layer in sections" :key="layer.id" class="nav__link" :href="`#layer-${layer.id}`">
          <span class="nav__layer-title">{{ layer.title }}</span>
          <span class="nav__count">{{ layer.items.length }}</span>
        </a>
        <div v-for="layer in sections" :key="`${layer.id}-items`" class="nav__group">
          <div class="nav__group-title">{{ layer.title }}</div>
          <a
            v-for="item in layer.items"
            :key="item.id"
            class="nav__item"
            :href="`#card-${item.id}`"
            :class="{ 'nav__item--bad': rawValueCount(item) > 0 }"
          >
            {{ item.id }}
          </a>
          <div v-if="!layer.items.length" class="nav__empty">（已按当前筛选隐藏）</div>
        </div>
      </nav>

      <footer class="nav__foot">
        <div>共 {{ counts.total }} 个 .vue</div>
        <div>已挂载 {{ report.mounted }} 格 · 成功 {{ report.ok }} · 失败 {{ report.error }}</div>
        <div>显示 {{ visibleCount }} / {{ counts.total }}</div>
      </footer>
    </aside>

    <main class="doc">
      <header class="hero">
        <div class="hero__eyebrow">改造前的地形图 · {{ counts.total }} 个真实组件</div>
        <h1>归源组件体系清点</h1>
        <p class="hero__lead">
          每一张卡片都是 <strong>真实 SFC 挂载</strong>的结果，不是抄出来的 markup：
          同样的 scope-id、同样的 props 校验、同样的 scoped 样式。改动前后可以对着同一张卡片比对。
        </p>

        <div class="hero__stats">
          <div class="stat">
            <span class="stat__num">{{ counts.total }}</span>
            <span class="stat__label">.vue 总数</span>
          </div>
          <div class="stat">
            <span class="stat__num">{{ counts.withRequiredProps }}</span>
            <span class="stat__label">有必填 props（挂载成本）</span>
          </div>
          <div class="stat">
            <span class="stat__num">{{ counts.needsApi }}</span>
            <span class="stat__label">直接依赖 api 层</span>
          </div>
          <div class="stat">
            <span class="stat__num">{{ counts.scopedStyle }}</span>
            <span class="stat__label">scoped 样式</span>
          </div>
          <div class="stat">
            <span class="stat__num">{{ n(galleryData.items.reduce((s, i) => s + rawValueCount(i), 0)) }}</span>
            <span class="stat__label">静态扫描命中的裸值</span>
          </div>
        </div>

        <div class="hero__controls">
          <span class="muted">主题：</span>
          <button
            v-for="t in THEMES"
            :key="t"
            type="button"
            class="theme-btn"
            :class="{ 'theme-btn--on': theme === t }"
            @click="setTheme(t)"
          >
            {{ t }}
          </button>
          <span class="hero__hint muted">切换主题会同时刷新令牌「实取值」列。</span>
        </div>

        <div class="hero__controls hero__controls--switches">
          <label class="nav__toggle">
            <input v-model="expandAllMatrices" type="checkbox" />
            展开全部矩阵（默认关：全部铺开时，矩阵实例数会翻好几倍）
          </label>
          <label class="nav__toggle">
            <input v-model="recycleOffscreen" type="checkbox" />
            离屏回收（离开视口就卸载探针，滚再久 DOM 也不会越长）
          </label>
        </div>
      </header>

      <TokenSpecimens ref="tokensRef" />

      <section v-for="layer in sections" :id="`layer-${layer.id}`" :key="layer.id" class="layer-section">
        <header class="layer-section__head">
          <h2>{{ layer.title }}</h2>
          <span class="layer-section__count">{{ layer.items.length }}</span>
          <p class="muted">{{ layer.note }}</p>
        </header>

        <ComponentCard v-for="(item, index) in layer.items" :key="item.id" :item="item" :index="index" />

        <p v-if="!layer.items.length" class="muted">该层当前无可见组件。</p>
      </section>

      <footer class="doc__foot">
        <p class="muted">
          数据源：<code>scripts/extract-components.mjs</code> → <code>gallery/data/components.json</code>。
          修改组件后重新运行该脚本即可，画廊不做第二次猜测。
        </p>
      </footer>
    </main>
  </div>
</template>
