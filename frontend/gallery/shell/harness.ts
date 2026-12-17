import { h, type VNodeChild } from 'vue'
import type { ComponentItem } from './contract'
import { iconNames } from './autoProps'
import * as fx from './fixtures'

/**
 * 每个组件的「展台脚本」。
 *
 * 没有覆盖项的组件走 autoProps 自动生成，不写也能渲染 ——
 * 覆盖项只做三件事：给更真实的入参、定义有意义的状态矩阵、写明为什么某个维度省略。
 */

export interface HarnessState {
  label: string
  props?: Record<string, unknown>
  note?: string
}

export interface HarnessAxis {
  prop: string
  label: string
  values: unknown[]
  /** 超过这个数量改用网格而非单行 */
  grid?: boolean
}

export interface Harness {
  props?: Record<string, unknown>
  slots?: Record<string, () => VNodeChild>
  notes?: string[]
  states?: HarnessState[]
  axes?: HarnessAxis[]
  containerHeight?: number
  containerClass?: string
  /** 浮层/Teleport 组件：默认走展台浮层，避免污染画廊页面 */
  overlay?: boolean
  /** 明确不渲染的理由 */
  skipRender?: string
}

const text = (value: string) => () => h('span', value)

/** 只允许这几个 prop 名自动成为「视觉轴」，避免把语义布尔做成轴 */
const AXIS_PROPS = new Set(['variant', 'size', 'tone', 'type', 'position', 'placement'])

export function autoAxes(item: ComponentItem): HarnessAxis[] {
  const axes: HarnessAxis[] = []
  for (const prop of item.props) {
    if (!AXIS_PROPS.has(prop.name)) continue
    if (prop.values.length < 2 || prop.values.length > 8) continue
    axes.push({ prop: prop.name, label: prop.name, values: prop.values })
  }
  return axes
}

export const HARNESS: Record<string, Harness> = {
  /* ── 原子件 ─────────────────────────────────────────────── */
  BaseButton: {
    slots: { default: text('保存族谱') },
    axes: [
      { prop: 'variant', label: 'variant', values: ['primary', 'secondary', 'ghost', 'danger', 'warning', 'success'] },
      { prop: 'size', label: 'size', values: ['sm', 'md', 'lg'] },
    ],
    states: [
      { label: 'disabled', props: { disabled: true } },
      { label: 'loading', props: { loading: true } },
      { label: 'block', props: { block: true } },
      { label: 'to（渲染为 RouterLink）', props: { to: '/dashboard' } },
    ],
    notes: ['hover / focus-visible 由 Playwright 真实交互截图取证，见 gallery/audit/hover-focus。'],
  },
  BaseTag: {
    slots: { default: text('已整理') },
    axes: [
      { prop: 'variant', label: 'variant', values: ['neutral', 'accent', 'success', 'warning', 'error', 'info'] },
      { prop: 'size', label: 'size', values: ['sm', 'md', 'lg'] },
    ],
    states: [
      { label: 'outlined', props: { outlined: true } },
      { label: 'pill', props: { pill: true } },
    ],
  },
  AppIcon: {
    axes: [{ prop: 'name', label: `name（${iconNames.length} 个图标全展）`, values: iconNames, grid: true }],
    notes: ['图标注册表在 src/lib/icons.ts，轴取值直接读该文件导出，不手抄。'],
  },
  AppSelect: {
    props: { modelValue: 'updatedAt', options: fx.appSelectOptions },
    states: [
      { label: 'default', props: {} },
      { label: 'searchable', props: { searchable: true } },
      { label: 'disabled', props: { disabled: true } },
      { label: '空选项', props: { options: [], modelValue: '' } },
    ],
    axes: [
      { prop: 'variant', label: 'variant', values: ['default', 'compact', 'inline', 'privacy'] },
      { prop: 'size', label: 'size', values: ['sm', 'md'] },
    ],
  },
  UserAvatar: {
    props: { name: '朱元璋' },
    notes: ['无 avatarUrl 时走首字/印章回退，正是需要检视的默认分支。'],
  },
  BaseEmptyState: {
    props: { title: '还没有出版数据', description: '创建第一个家谱，或导入 GEDCOM 文件开始整理。' },
    slots: { default: () => h('span', '默认插槽（操作区）') },
  },
  FeedbackStrip: {
    props: { type: 'error', message: '保存失败：网络连接中断，请重试。' },
    notes: ['反馈条的四种语气应当同宽同高，此处逐条对照。'],
  },
  AccountStatusState: {
    states: [
      { label: 'loading', props: { loading: true, hasError: false, isEmpty: false } },
      { label: 'hasError', props: { loading: false, hasError: true, isEmpty: false } },
      { label: 'isEmpty', props: { loading: false, hasError: false, isEmpty: true } },
      { label: '正常（不渲染）', props: { loading: false, hasError: false, isEmpty: false } },
    ],
  },
  DarkModeToggle: { notes: ['直接读写 ui store 的主题状态，点击即切换全站主题。'] },

  /* ── 浮层与反馈 ─────────────────────────────────────────── */
  BaseDialog: {
    props: { visible: true, title: '确认迁出该支系？' },
    slots: {
      default: () => h('p', '迁出后该支系将从本谱主线中移出，但仍可在分支管理中找回。'),
      footer: () => h('span', 'footer 插槽（按钮组）'),
    },
    overlay: true,
  },
  ConfirmDialog: {
    props: { modelValue: true, title: '删除出版数据', message: '删除后不可恢复，确认继续？' },
    overlay: true,
  },
  ToastHost: {
    notes: ['Toast 由 useToast() 的模块级状态驱动，画廊不会自动弹出；点击下方按钮可触发一条真实 toast。'],
    states: [{ label: '触发一条成功提示', props: {}, note: 'runtime-action:toast' }],
  },
  CommandKPalette: {
    notes: ['命令面板由全局 ⌘K / Ctrl+K 监听唤起；在画廊里按一次组合键即可打开真实面板。'],
    overlay: true,
  },
  ValidationDialog: {
    // 默认关闭：打开会请求真实 publication 校验接口，并可能遮住整个静态画廊。
    props: { open: false, pubId: null },
    overlay: true,
  },
  PersonConflictDialog: {
    props: { visible: true, conflict: fx.conflictState },
    overlay: true,
  },
  KinshipCalculatorDialog: { props: { publication: fx.publication }, overlay: true },
  LexiconSwitcher: { overlay: true, notes: ['辞书切换直接作用于 lexicon store，切换后全站文案一起变。'] },
  ThemeSelector: { overlay: true },
  ExportDialog: { props: { modelValue: true }, overlay: true },
  GedcomImportDialog: { props: { visible: true }, overlay: true },

  /* ── 表单与控制 ─────────────────────────────────────────── */
  LoginForm: { notes: ['提交会调用 api/auth，画廊里网络请求会失败——这是有意暴露的边界。'] },
  RegisterForm: { notes: ['同上：只检视表单视觉与校验态，不打通后端。'] },
  AdminUserCreateForm: {},
  ShareLinkManager: { props: { publicationId: 1 } },
  CollaboratorInvitePanel: {
    props: {
      searchQuery: '刘',
      searchResults: fx.userSearchResults,
      selectedUser: fx.userSearchResults[0],
      newRole: 'EDITOR',
      searching: false,
      adding: false,
    },
  },
  SelectionZoomBar: {
    props: {
      focusFamilyLabel: '凤阳朱氏 · 明皇室',
      zoom: 1,
      hasSelectedPerson: true,
      selectedPersonName: '朱元璋',
      selectedPersonMeta: '第一世 · 太祖高皇帝',
      relationshipToSelected: fx.kinshipTerm,
      canFocusSelectedBranch: true,
    },
  },
  SubtreeRootSelector: { props: { modelValue: true, publicationId: 1 } },

  /* ── 业务复合件 ─────────────────────────────────────────── */
  PersonCardSvg: {
    notes: ['入参直接来自 layoutPublication(samplePublication, defaultSettings) 的真实布局结果。'],
    containerHeight: 260,
    states: [
      { label: '默认', props: {} },
      { label: 'selected', props: { selected: true } },
      { label: 'hovered', props: { hovered: true } },
      { label: 'subdued（分支外）', props: { subdued: true } },
      { label: 'kinshipNote', props: { kinshipNote: '堂兄' } },
      { label: 'compact（关闭照片）', props: { settings: { ...fx.settings, showPhoto: false } } },
    ],
  },
  PersonEditorDrawer: {
    props: {
      open: true,
      person: fx.person,
      publicationId: 1,
      suggestion: '国瑞',
      lineageSuggestion: '第一世',
      details: fx.personDetailItems,
      spouse: fx.spouse,
      extraSpouses: [],
      parents: fx.people.slice(1, 3),
      parentFamilies: [fx.parentFamilyItem],
      children: fx.people.slice(3, 6),
      childItems: fx.childItems,
      canAddSpouse: true,
      hasCompleteParents: true,
      canSwapAdults: true,
      isSelectedBranchFocused: true,
      canSetBranchMode: true,
      branchMode: 'married-out',
      parentActionLabel: '指定父系',
      branchActionLabel: '设为分支起点',
      kinshipLabel: '父亲',
      allPeople: fx.people,
    },
    containerHeight: 720,
    containerClass: 'gallery-stage--drawer',
  },
  PersonRelativesSection: {
    props: {
      spouse: fx.spouse,
      parents: fx.people.slice(1, 3),
      children: fx.people.slice(3, 6),
      childItems: fx.childItems,
      canAddSpouse: true,
      hasCompleteParents: true,
      parentActionLabel: '指定父系',
    },
  },
  PersonBasicInfoSection: { props: { person: fx.person } },
  PersonAccountsHeader: {
    props: { totalAccounts: 12, aliveAccounts: 5, loading: false, deriving: false, cleaningOrphans: false, error: null },
    states: [
      { label: '正常', props: {} },
      { label: 'loading', props: { loading: true } },
      { label: 'error', props: { error: '账号派生失败：后端 502' } },
    ],
  },
  PersonClaimManager: { props: { publicationId: 1 } },
  PublicationCard: {
    props: { publication: fx.publicationSummary, openingId: null, deleteConfirmId: null, deletingId: null },
    states: [
      { label: '默认', props: {} },
      { label: 'opening', props: { openingId: 1 } },
      { label: 'deleteConfirm', props: { deleteConfirmId: 1 } },
      { label: 'deleting', props: { deletingId: 1 } },
    ],
  },
  PublicationArchiveSection: {
    props: {
      title: '出版档案',
      publications: [fx.publicationSummary],
      filteredPublications: [fx.publicationSummary],
      searchQuery: '',
      sortBy: 'updatedAt',
      sortOptions: fx.appSelectOptions,
      openingId: null,
      deleteConfirmId: null,
      deletingId: null,
    },
  },
  PublicationTemplateSection: {
    props: { samples: [fx.builtinSample], expanded: true, cloningSampleId: null, title: '从内置样例开始' },
  },
  PublicationCanvas: {
    props: {
      publication: fx.publication,
      settings: fx.settings,
      layout: fx.layout,
      selectedPersonId: fx.person?.id ?? '',
      panX: 0,
      panY: 0,
    },
    containerHeight: 560,
    notes: ['画布按真实 publication + layout 渲染，缩放由容器宽度决定；此处固定 560px 高检视可视区。'],
  },
  PoeticHeader: {
    props: { eyebrow: '洪武 · 凤阳', title: '凤阳朱氏' },
    states: [{ label: '带副标题', props: { subtitle: '明皇室十四世谱系' } }],
  },
  WorkbenchHeader: {},
  WorkbenchPanels: {
    containerHeight: 640,
    notes: ['面板组依赖 19 个入参，全部来自真实 settings/history 形状；打开其中一个面板检视。'],
  },
  CanvasToolbar: {
    props: {
      layoutPanelOpen: false,
      historyOpen: false,
      validationOpen: false,
      canReturnToMainBranch: true,
      canUndo: true,
      canRedo: false,
    },
  },
  HistoryPanel: {
    props: {
      open: true,
      canUndo: true,
      canRedo: false,
      historyPastCount: 3,
      historyFutureCount: 0,
      visibleHistoryEntries: fx.historyEntries,
    },
    containerHeight: 420,
  },
  LayoutSettingsPanel: { props: { open: true, settings: fx.settings }, containerHeight: 620 },
  BranchMountManager: { props: { person: fx.person, publicationId: 1 } },
  BranchSyncPanel: { props: { publicationId: 1 } },
  CollaboratorList: { props: { records: fx.accessRecords, loading: false } },
  CollaboratorManager: { props: { publicationId: 1 } },
  CollaboratorRoleGuide: { props: { visible: true } },
  GlobalSearch: { notes: ['输入框会调用 /api/search，画廊内请求失败属预期，重点看空态与骨架。'] },
  ValidationPanel: { props: { pubId: 1 }, containerHeight: 420 },

  /* ── 页面级视图 ─────────────────────────────────────────── */
  InfoDocumentView: {
    states: [
      { label: 'privacy', props: { variant: 'privacy' } },
      { label: 'terms', props: { variant: 'terms' } },
    ],
    containerHeight: 640,
    containerClass: 'gallery-stage--viewport',
  },
  WorkbenchView: {
    props: { publicationId: 1 },
    containerHeight: 720,
    containerClass: 'gallery-stage--viewport',
    notes: ['工作台会调用 api/publication 拉数据；无后端时停在加载/空态，这是真实的无数据分支。'],
  },
  PublicationStatsView: { props: { publicationId: 1 }, containerHeight: 620, containerClass: 'gallery-stage--viewport' },
  PublicationActivityView: { props: { publicationId: 1 }, containerHeight: 620, containerClass: 'gallery-stage--viewport' },
  TimelineView: { props: { publicationId: 1 }, containerHeight: 620, containerClass: 'gallery-stage--viewport' },
  AdminReviewView: { props: { pubId: 1 }, containerHeight: 620, containerClass: 'gallery-stage--viewport' },
  LandingView: { containerHeight: 720, containerClass: 'gallery-stage--viewport' },
  LoginView: { containerHeight: 640, containerClass: 'gallery-stage--viewport' },
  NotFoundView: { containerHeight: 480, containerClass: 'gallery-stage--viewport' },
  ShareView: { containerHeight: 640, containerClass: 'gallery-stage--viewport' },
  SamplePreviewView: { containerHeight: 720, containerClass: 'gallery-stage--viewport' },
  DashboardView: { containerHeight: 720, containerClass: 'gallery-stage--viewport' },
  SettingsView: { containerHeight: 640, containerClass: 'gallery-stage--viewport' },
  ProfileEditView: { containerHeight: 640, containerClass: 'gallery-stage--viewport' },
  PublicationListView: { containerHeight: 720, containerClass: 'gallery-stage--viewport' },
  PublicationLayout: { containerHeight: 720, containerClass: 'gallery-stage--viewport' },
  BookEditorView: { containerHeight: 720, containerClass: 'gallery-stage--viewport' },
  AdminLayout: { containerHeight: 640, containerClass: 'gallery-stage--viewport' },
  AdminUsersView: { containerHeight: 640, containerClass: 'gallery-stage--viewport' },
  AdminAccountsView: { containerHeight: 640, containerClass: 'gallery-stage--viewport' },
  AuditLogView: { containerHeight: 640, containerClass: 'gallery-stage--viewport' },
  App: {
    skipRender: 'App.vue 是根壳组件，内部依赖真实 router-view 与全局鉴权引导；在画廊里挂载它等于重复挂载一个应用，会污染整页。',
  },
}

export function harnessFor(id: string): Harness {
  return HARNESS[id] ?? {}
}
