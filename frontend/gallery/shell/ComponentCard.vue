<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, provide, reactive, ref } from 'vue'
import { routeLocationKey, type RouteLocationNormalizedLoaded } from 'vue-router'
import Probe from './Probe.vue'
import { autoProps } from './autoProps'
import { auditFlags, rawValueCount, type ComponentItem, type PropSpec } from './contract'
import { harnessFor } from './harness'
import { statusOf, reportVersion } from './report'
import { createPublicationContext, PUBLICATION_CONTEXT_KEY } from './publicationContext'
import { expandAllMatrices, recycleOffscreen } from './viewState'

/**
 * 一个组件的完整卡片：契约 + 真实渲染 + 状态矩阵 + 审计标注。
 *
 * 渲染是懒的（进入视口前不挂载）：72 个组件同时挂载会让页面卡死，
 * 也会让「谁渲染失败」的台账失去意义。
 */
const props = defineProps<{ item: ComponentItem; index: number }>()

const harness = computed(() => harnessFor(props.item.id))
const baseProps = computed(() => ({ ...autoProps(props.item.props), ...(harness.value.props ?? {}) }))

/* ── 懒挂载 ────────────────────────────────────────────── */
const params = new URLSearchParams(location.search)
// ?all=1 关掉懒挂载：自动化验收要的是确定性，不是省电
const forceMount = params.has('all')
const root = ref<HTMLElement | null>(null)
const visible = ref(forceMount)
let observer: IntersectionObserver | null = null

onMounted(() => {
  if (forceMount || !root.value) return
  // 进入 1200px 内就挂载；离开后回吐——否则滚到底之后几十个真实组件
  // （含 SVG 画布、抽屉、40 个图标的网格）会一直活在 DOM 里，越滚越卡。
  observer = new IntersectionObserver(
    entries => {
      for (const entry of entries) {
        if (entry.isIntersecting) visible.value = true
        else if (recycleOffscreen.value) visible.value = false
      }
    },
    { rootMargin: '1200px 0px' },
  )
  observer.observe(root.value)
})
onBeforeUnmount(() => observer?.disconnect())

/* ── props 试验台 ──────────────────────────────────────── */
const overrides = reactive<Record<string, unknown>>({})

function controlKind(p: PropSpec): 'boolean' | 'select' | 'number' | 'text' {
  const t = p.type.replace(/\s+/g, '')
  if (t === 'boolean') return 'boolean'
  if (p.values.length > 1 && p.values.length <= 10) return 'select'
  if (t === 'number') return 'number'
  return 'text'
}

const editableProps = computed(() =>
  props.item.props.filter(p => {
    const kind = controlKind(p)
    return kind !== 'text' || p.type.trim() === 'string'
  }),
)

const liveProps = computed(() => ({ ...baseProps.value, ...overrides }))

function currentValue(name: string): unknown {
  return name in overrides ? overrides[name] : baseProps.value[name]
}

function setOverride(name: string, value: unknown) {
  overrides[name] = value
}

function resetOverrides() {
  for (const key of Object.keys(overrides)) delete overrides[key]
}

/* ── 浮层展台 ──────────────────────────────────────────── */
const needsOverlay = computed(() => harness.value.overlay ?? (props.item.teleports || props.item.positionFixed))
const overlayOpen = ref(false)

/* ── 状态矩阵 ──────────────────────────────────────────── */
const matricesEnabled = !params.has('light')
// 矩阵默认折叠：它们是「要看的时候才展开」的东西，不是首屏负担。
// 展开后一组 AppIcon 就是 40 个实例，全部卡片默认铺开等于自找卡顿。
const matricesOpenLocal = ref(false)
const showMatrices = computed(() => matricesEnabled && (expandAllMatrices.value || matricesOpenLocal.value))
const axes = computed(() => (showMatrices.value ? (harness.value.axes ?? []) : []))
const states = computed(() => (showMatrices.value ? (harness.value.states ?? []) : []))
const matrixSlotCount = computed(
  () => (harness.value.axes ?? []).reduce((sum, axis) => sum + axis.values.length, 0) + (harness.value.states?.length ?? 0),
)

const flags = computed(() => auditFlags(props.item))
const status = computed(() => {
  // 版本号进依赖，Map 本身不进响应式系统
  void reportVersion.value
  return statusOf(props.item.id)
})

const sourceHref = computed(() => `file:///${props.item.absFile}`)

/* ── 页面级视图：注入一份「像真的」当前路由 ─────────────────
   WorkbenchView / PublicationStatsView / PublicationActivityView 等视图
   直接读 useRoute().params，而不是全部走 props。画廊只有一个全局 router，
   不可能同时停在 22 个视图各自的路径上 —— 所以给每张视图卡片 provide 一份
   路由上下文（vue-router 的 useRoute 本质就是 inject(routeLocationKey)）。
   这是受控注入，不是伪造渲染：params 与应用的 router 参数名一致。 */
const VIEW_ROUTE: Record<string, string> = {
  WorkbenchView: '/publication/1',
  PublicationStatsView: '/publication/1/stats',
  PublicationActivityView: '/publication/1/activity',
  TimelineView: '/publication/1/timeline',
  PublicationLayout: '/publication/1',
  AdminReviewView: '/dashboard/admin/publications/1/reviews',
  AdminAccountsView: '/dashboard/admin/publications/1/accounts',
  BookEditorView: '/book-editor/publication/1',
  SamplePreviewView: '/sample/ming',
  ShareView: '/share/demo-token',
  InfoDocumentView: '/privacy',
  LandingView: '/',
  LoginView: '/login',
  DashboardView: '/dashboard',
  PublicationListView: '/dashboard/publications',
  SettingsView: '/dashboard/settings',
  ProfileEditView: '/dashboard/profile/edit',
  AdminUsersView: '/dashboard/admin/users',
  AdminLayout: '/dashboard',
  AuditLogView: '/dashboard/admin/logs',
  NotFoundView: '/not-found',
}

const viewPath = VIEW_ROUTE[props.item.id]
if (props.item.layer === 'view' && viewPath) {
  const injectedRoute = reactive({
    path: viewPath,
    name: viewPath.replace(/^\//, '') || 'landing',
    params: { id: '1', pubId: '1', pub: '1', publicationId: '1', token: 'demo-token', sampleId: 'ming' },
    query: {},
    hash: '',
    fullPath: viewPath,
    meta: { public: true },
    matched: [],
    redirectedFrom: undefined,
  })
  provide(routeLocationKey, injectedRoute as unknown as RouteLocationNormalizedLoaded)
}

/* ── 只在 PublicationLayout 里才活的视图：按同一形状 provide 上下文 ──
   WorkbenchView / PublicationStatsView / PublicationActivityView / TimelineView
   不接 props，第一行就是 inject(PUBLICATION_CONTEXT_KEY)。
   不给上下文，它们必然崩；给了，就能看到真实排版。 */
const NEEDS_PUBLICATION_CONTEXT = new Set([
  'WorkbenchView',
  'PublicationStatsView',
  'PublicationActivityView',
  'TimelineView',
])
if (NEEDS_PUBLICATION_CONTEXT.has(props.item.id)) {
  provide(PUBLICATION_CONTEXT_KEY, createPublicationContext())
}
const layerClass = computed(() => `layer-${props.item.layer}`)
const contractOpen = ref(false)
</script>

<template>
  <article :id="`card-${item.id}`" ref="root" class="card" :class="layerClass" :data-card="item.id">
    <header class="card__head">
      <div class="card__title-row">
        <span class="card__index">{{ String(index + 1).padStart(2, '0') }}</span>
        <h3 class="card__title">{{ item.id }}</h3>
        <span class="card__layer">{{ item.layer }}</span>
        <span v-if="item.teleports" class="chip chip--info">Teleport</span>
        <span v-if="item.positionFixed" class="chip chip--info">fixed</span>
        <span v-if="!item.hasScopedStyle" class="chip chip--warn">非 scoped</span>
        <span v-if="status?.state === 'error'" class="chip chip--error">渲染失败</span>
        <span class="card__spacer" />
        <a class="card__source" :href="sourceHref" :title="item.absFile">{{ item.file }}:1</a>
      </div>

      <div class="card__meta">
        <span>{{ item.lines }} 行</span>
        <span>{{ item.props.length }} props</span>
        <span>{{ item.emits.length }} emits</span>
        <span>{{ item.slots.length }} slots</span>
        <span>{{ item.tokens.length }} token</span>
        <span :class="{ 'meta--bad': item.usedByCount === 0 }">被引用 {{ item.usedByCount }} 次</span>
        <span v-if="rawValueCount(item)" class="meta--bad">{{ rawValueCount(item) }} 处裸值</span>
      </div>

      <ul v-if="flags.length" class="card__flags">
        <li v-for="flag in flags" :key="flag.text" :class="`flag flag--${flag.level}`">{{ flag.text }}</li>
      </ul>

      <ul v-if="harness.notes?.length" class="card__notes">
        <li v-for="note in harness.notes" :key="note">{{ note }}</li>
      </ul>
    </header>

    <section class="card__section">
      <div class="card__section-head">
        <h4>渲染</h4>
        <button
          v-if="matricesEnabled && matrixSlotCount > 0 && !showMatrices"
          type="button"
          class="link-btn link-btn--strong"
          @click="matricesOpenLocal = true"
        >
          展开矩阵（{{ matrixSlotCount }} 格）
        </button>
        <button
          v-else-if="matricesEnabled && matrixSlotCount > 0"
          type="button"
          class="link-btn"
          @click="matricesOpenLocal = false"
        >
          收起矩阵
        </button>
        <button type="button" class="link-btn" @click="contractOpen = !contractOpen">
          {{ contractOpen ? '收起契约' : '查看契约' }}
        </button>
        <button type="button" class="link-btn" @click="resetOverrides">重置 props</button>
      </div>

      <div v-if="contractOpen" class="contract">
        <table v-if="item.props.length" class="contract__table">
          <thead>
            <tr><th>prop</th><th>类型</th><th>默认</th><th>说明</th></tr>
          </thead>
          <tbody>
            <tr v-for="p in item.props" :key="p.name">
              <td><code>{{ p.name }}</code><span v-if="p.required" class="req">*</span></td>
              <td><code>{{ p.type }}</code></td>
              <td>
                <code v-if="p.default !== undefined">{{ JSON.stringify(p.default) }}</code>
                <code v-else-if="p.defaultSource">() =&gt; …</code>
                <span v-else class="muted">—</span>
              </td>
              <td class="muted">{{ p.doc || '—' }}</td>
            </tr>
          </tbody>
        </table>
        <p v-else class="muted">无 props。</p>
        <div class="contract__line">
          <strong>emits</strong>
          <code v-if="item.emits.length">{{ item.emits.map(e => e.name).join(', ') }}</code>
          <span v-else class="muted">—</span>
        </div>
        <div class="contract__line">
          <strong>slots</strong>
          <code v-if="item.slots.length">{{ item.slots.join(', ') }}</code>
          <span v-else class="muted">—</span>
        </div>
        <div class="contract__line">
          <strong>依赖</strong>
          <code v-if="item.deps.length">{{ item.deps.join(', ') }}</code>
          <span v-else class="muted">无</span>
        </div>
        <div v-if="item.childComponents.length" class="contract__line">
          <strong>子组件</strong>
          <code>{{ item.childComponents.map(c => c.name).join(', ') }}</code>
        </div>
        <div v-if="item.usedBy.length" class="contract__line contract__line--wrap">
          <strong>被谁引用</strong>
          <code v-for="u in item.usedBy" :key="u.file">{{ u.file }}<template v-if="u.count > 1"> ×{{ u.count }}</template></code>
        </div>
      </div>

      <div v-if="editableProps.length" class="playground">
        <label v-for="p in editableProps" :key="p.name" class="playground__field">
          <span class="playground__name">{{ p.name }}</span>
          <input
            v-if="controlKind(p) === 'boolean'"
            type="checkbox"
            :checked="Boolean(currentValue(p.name))"
            @change="setOverride(p.name, ($event.target as HTMLInputElement).checked)"
          />
          <select
            v-else-if="controlKind(p) === 'select'"
            :value="String(currentValue(p.name) ?? '')"
            @change="setOverride(p.name, ($event.target as HTMLSelectElement).value)"
          >
            <option value="">（不传）</option>
            <option v-for="value in p.values" :key="value" :value="value">{{ value }}</option>
          </select>
          <input
            v-else-if="controlKind(p) === 'number'"
            type="number"
            :value="Number(currentValue(p.name) ?? 0)"
            @input="setOverride(p.name, Number(($event.target as HTMLInputElement).value))"
          />
          <input
            v-else
            type="text"
            :value="String(currentValue(p.name) ?? '')"
            @input="setOverride(p.name, ($event.target as HTMLInputElement).value)"
          />
        </label>
      </div>

      <div v-if="harness.skipRender" class="skip">
        <strong>不挂载：</strong>{{ harness.skipRender }}
      </div>

      <template v-else>
        <div v-if="needsOverlay && !overlayOpen" class="overlay-teaser">
          <p>该组件是浮层 / Teleport，直接内联渲染会盖住整页。</p>
          <button type="button" class="stage-btn" @click="overlayOpen = true">在浮层展台中打开</button>
        </div>

        <Probe
          v-else-if="visible"
          :file="item.file"
          :viewId="item.id"
          label="default"
          :componentProps="liveProps"
          :slots="harness.slots"
          :height="harness.containerHeight"
          :containerClass="harness.containerClass"
        />
        <div v-else class="probe-placeholder">进入视口后挂载…</div>

        <Teleport v-if="overlayOpen" to="body">
          <div class="overlay-stage" data-overlay-stage>
            <Probe
              :file="item.file"
              :viewId="item.id"
              label="overlay"
              :componentProps="liveProps"
              :slots="harness.slots"
              :containerClass="harness.containerClass"
            />
            <button type="button" class="overlay-stage__close" @click="overlayOpen = false">
              关闭浮层 · {{ item.id }}
            </button>
          </div>
        </Teleport>
      </template>
    </section>

    <section v-for="axis in axes" :key="axis.prop" class="card__section">
      <div class="card__section-head">
        <h4>{{ axis.label }} 矩阵</h4>
        <span class="muted">{{ axis.values.length }} 格</span>
      </div>
      <div class="matrix" :class="{ 'matrix--grid': axis.grid }">
        <div v-for="value in axis.values" :key="String(value)" class="matrix__cell">
          <div class="matrix__label">{{ String(value) }}</div>
          <Probe
            v-if="visible"
            :file="item.file"
            :viewId="item.id"
            :label="`${axis.prop}=${String(value)}`"
            :componentProps="{ ...baseProps, [axis.prop]: value }"
            :slots="harness.slots"
          />
        </div>
      </div>
    </section>

    <section v-if="states.length" class="card__section">
      <div class="card__section-head">
        <h4>状态矩阵</h4>
        <span class="muted">{{ states.length }} 态</span>
      </div>
      <div class="matrix">
        <div v-for="state in states" :key="state.label" class="matrix__cell">
          <div class="matrix__label">{{ state.label }}</div>
          <Probe
            v-if="visible"
            :file="item.file"
            :viewId="item.id"
            :label="`state=${state.label}`"
            :componentProps="{ ...baseProps, ...(state.props ?? {}) }"
            :slots="harness.slots"
            :height="harness.containerHeight"
            :containerClass="harness.containerClass"
          />
          <div v-if="state.note" class="matrix__note">{{ state.note }}</div>
        </div>
      </div>
    </section>
  </article>
</template>
