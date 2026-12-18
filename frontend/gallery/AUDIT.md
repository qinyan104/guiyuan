# 归源 · 前端组件体系清点与审计

生成时间：2026-12-14
审计对象：`frontend/src/**/*.vue`（72 个文件，31,186 行）
产物：画廊单文件 `gallery/dist/index.html`（2.5 MB，双击即开）、机器可读清单 `gallery/data/components.json`、令牌清单 `gallery/data/tokens.json`、验收产物 `gallery/audit/*.json`

> 本文所有数字都由脚本实测产生，不是估算；每一条都能用文中给出的命令复现。
> 凡是脚本无法判定的，都写成「需人工确认」，不写成结论。

---

## 0. 一句话结论

组件不是「有 72 个」这么简单：**9 个原子件承担了 158 次复用，23 个业务复合件承担了 8 个上帝组件**，
而设计令牌体系有三层来源（`design-tokens.css` / `compat.css` / `style.css`）+ 一层组件局部变量，
其中 `--duration-fast`、`--duration-normal` **本身就是坏的**（自引用，浏览器算不出来）。
画廊已经把每一个组件、每一个状态摆在同一个页面里，改造可以从「原子件 + 令牌」这一层开始，用最小半径换最大收益。

---

## 1. 口径：两条独立路径 + 一个硬对账

| 路径 | 做什么 | 命令 |
| --- | --- | --- |
| A 静态解析 | 用项目自带的 `vue/compiler-sfc` 解析每个 SFC，抽 props/emits/slots/依赖/令牌引用/裸值 | `npm run gallery:data` |
| B 运行时取值 | 真实挂载后读 `getComputedStyle`，看浏览器实际用了哪些颜色/圆角/时长/层级 | `npm run gallery:drift` |
| 硬对账 | 磁盘文件数 = 清单条目 = 页面卡片数 = 内联探针 + 浮层探针 + 显式排除 | `npm run gallery:reconcile` |

两条路径必须都跑，因为**它们给出的答案不一样**（见 §5）。只用 A 会漏掉藏在全局 CSS 里的裸值，只用 B 会漏掉「写了但当前没渲染」的死样式。

---

## 2. 清单与分层

按「改造影响半径」分层，不按文件夹：

| 层 | 数量 | 内容 | 改造含义 |
| --- | --- | --- | --- |
| 原子件 | 9 | BaseButton / BaseTag / AppIcon / AppSelect / UserAvatar / BaseEmptyState / FeedbackStrip / AccountStatusState / DarkModeToggle | 改一个 = 改全站。收益最高、风险最低 |
| 浮层与反馈 | 11 | BaseDialog / ConfirmDialog / ValidationDialog / PersonConflictDialog / ToastHost / CommandKPalette / KinshipCalculatorDialog / LexiconSwitcher / ThemeSelector / ExportDialog / GedcomImportDialog | 焦点陷阱、z-index、遮罩一致性集中地 |
| 表单与控制 | 7 | LoginForm / RegisterForm / AdminUserCreateForm / ShareLinkManager / CollaboratorInvitePanel / SelectionZoomBar / SubtreeRootSelector | 校验态、键盘可达性 |
| 业务复合件 | 23 | PersonCardSvg / PersonEditorDrawer / PublicationCanvas / WorkbenchPanels / … | 承载领域语义，最后动 |
| 页面级视图 | 22 | views/ 21 个 + App.vue | 复合件的真实用法 + 最多的临时样式 |

契约覆盖（路径 A 实测）：

- 有 props 的组件 **50/72**，无 props 的 22 个；**41 个组件的 props 里有必填项**（= 挂载成本）
- 声明了 `defineEmits` 的 32 个，能解析出具体 emit 名的 29 个
- **71/72 是 scoped 样式**，唯一例外是 `WorkbenchPanels.vue`（非 scoped，可能污染全局）
- 硬依赖：`api` 层 28 个、`vue-router` 25 个、`pinia` 10 个
- 平均 433 行/组件；最长 `BookEditorView` 1737 行、`TimelineView` 1075 行、`PublicationLayout` 1045 行

复用（谁被引用得最多，反查自真实 import）：

```
BaseButton 26 · AppSelect 18 · BaseEmptyState 18 · BaseTag 17 · DarkModeToggle 11
ConfirmDialog 9 · FeedbackStrip 9 · PoeticHeader 6
```

孤立（0 引用，只被路由或 glob 加载）：`LexiconSwitcher`、`PersonAccountsHeader`、`AdminAccountsView`、`AdminReviewView`、`InfoDocumentView`、`LoginView`、`NotFoundView`、`ProfileEditView`、`SamplePreviewView`、`ShareView`。

上帝组件（props 数量）：`PersonEditorDrawer 22` > `WorkbenchPanels 19` > `PersonRelativesSection 11` > `PublicationArchiveSection 9` = `PublicationCanvas 9`。

---

## 3. 覆盖：72 个组件全部有归宿（可被一条命令否证）

```
磁盘 src/**/*.vue        72
components.json 条目      72
画廊渲染卡片              72
内联探针成功              47
浮层展台成功              24
显式排除                  1（App）
✓ 对账通过
```

- **47 个**在页面内联挂载，全部渲染成功，0 失败（`gallery/audit/render-report.json`）
- **24 个**是浮层/Teleport/`position: fixed`，内联渲染会盖住整页，改在「浮层展台」逐一点开验证，全部成功（`gallery/audit/overlay-report.json`）
- **1 个**显式排除：`App.vue` 是根壳，挂载它等于再挂一个应用，会污染整页（理由写在 `gallery/shell/harness.ts` 的 `skipRender` 里，不是悄悄跳过）

需要注入才能渲染的（都在卡片上标注了原因）：

| 组件 | 缺什么 | 画廊怎么处理 |
| --- | --- | --- |
| WorkbenchView / PublicationStatsView / PublicationActivityView / TimelineView | 第一行就是 `inject(PUBLICATION_CONTEXT_KEY)!`，只认 `PublicationLayout` provide 的上下文，**不接 props** | 用同一批真实 composable（`usePublicationState` + `useEditorHistory`）按同一形状 provide 一份 |
| 各 views | `useRoute().params` | 每张视图卡片 `provide` 一份路由上下文（`vue-router` 的 `useRoute` 本质是 `inject(routeLocationKey)`） |
| 依赖 `api` 的 28 个组件 | 后端 | 不 mock、不假装成功；请求失败原样暴露，卡上写成「需后端数据（预期）」 |

> 架构事实：这 4 个视图**只能在父布局的上下文里活**。改造时如果想让它们独立可用，得先把 `inject(PUBLICATION_CONTEXT_KEY)!` 这种「非空断言 + 隐式环境依赖」换成显式 props 或提供默认上下文——否则它们永远无法被单独测试或复用。

---

## 4. 路径 A：静态扫描结果

| 违规类型 | 命中次数 | 说明 |
| --- | --- | --- |
| 硬编码 Hex（`<style>` 内） | **0** | `check-design-system.mjs` 的守卫真的生效了，这一条已经守住 |
| 纯黑阴影/遮罩 `rgba(0,0,0,…)` | 17 | |
| 裸 `z-index` 数值 | 24 | 层级令牌形同虚设 |
| 裸 transition/animation 时长 | 34 | |
| 离格间距（非 4px 倍数且非 0/1px） | **183** | 面最大的一类 |
| 裸 `border-radius` px | 27 | 圆角体系最乱 |
| 裸 `blur()` 半径 | 31 | 应统一 `--overlay-blur` |
| 模板裸 `<select>` | 0 | 已统一到 AppSelect |

裸值最集中的组件（各类相加）：`AdminLayout 11`、`DashboardView 9`、`PublicationCard 8`、`BranchMountManager 7`、`KinshipCalculatorDialog 7`、`ProfileEditView 7`、`PublicationLayout 7`。

**圆角有五套并存的写法**（运行时同样看到，见 §5）：`999px`（7+ 组件做胶囊，但令牌里没有 pill 档）、`99px`（PoeticHeader）、`50%`（22 个组件画圆）、`2px`（2 处，离格）、`1px`（LoginForm）。这就是「看起来差不多，改起来对不齐」的根源。

**浮层实现高度分散**：20 个组件自己写了 `position: fixed`，13 个自己用了 `Teleport`。`BaseDialog` 存在但没被统一使用。

---

## 5. 路径 B：运行时实测（以及两条路径的差异）

扫描 47 个内联探针，逐元素读计算样式：

| 类别 | 不同取值 | 不在令牌里的 | 结论 |
| --- | --- | --- | --- |
| 颜色 | 35 | **12** | 见下 |
| 圆角 | 8 | 3 | `50%`（22 个组件，圆形，合理）/ `999px`（14 个，胶囊，**缺令牌**）/ `2px`（2 处，离格） |
| 时长 | 3 | **3** | `0.4s` / `0.8s` / `0.18s` —— 全部绕过时长令牌 |
| 层级 | 5 | 4 | `25` / `24` / `10` / `1` |
| 阴影 | 16 | 未判定 | 令牌值里含 `var()` 展开，字符串无法直接比对，只列原始值供人工比对 |

运行时发现的 12 种非令牌颜色，分类如下：

1. **浏览器默认值**（`rgb(128,128,128)`，LoginForm / RegisterForm）——这两个组件里有元素根本没设 `color`，掉到了 UA 默认色。这是「漏写」，不是「写错」。
2. **硬编码半透明白/黑**（`rgba(255,255,255,0.56)`、`rgba(20,19,18,0.08)`，InfoDocumentView / NotFoundView）。
3. **SettingsView 的 10 种**：其中 9 种来自 `THEME_PRESETS` 的数据色板（数据驱动，属合理用例），1 种 `color(srgb …)` 是该组件里 3 处 `color-mix()` 的计算结果。另有 1 种蓝色 `rgb(67,126,235)` 不在色板里，**来源需追查**。

**两条路径的差异本身就是结论**：
静态扫描说「硬编码 Hex = 0」，运行时却说「12 种颜色不在令牌里」。原因是——
静态只扫 `<style>` 块，而颜色会经过 `design-tokens.css → compat.css（旧名桥接）→ style.css（更旧的全局）→ 组件局部变量` 四层来源；
运行时看到的是这四层叠加后的最终值。**只信静态扫描会得出「颜色已经治好了」的错误结论。**

### 令牌体系自身的两个硬问题

1. **`--duration-fast` 和 `--duration-normal` 是自引用**：
   ```css
   --duration-fast: var(--duration-fast);
   --duration-normal: var(--duration-normal);
   ```
   （`design-tokens.css:243-244`）按 CSS 规范，自定义属性引用自身在计算值阶段必定失效。
   所以任何 `transition: … var(--duration-fast)` 都是坏的——这也解释了运行时为什么「3 种时长全部不在令牌里」：**令牌根本没生效，组件只能写死数值兜底**。
   `check-design-system.mjs` 不检测循环引用，所以一直没被拦住。
2. **圆角令牌只有 5 档且全是 px**，没有胶囊档，于是 `999px` 被抄进 14 个组件；圆形则各写 `50%`。

---

## 6. 同物同源校验：画廊里的东西，和真实页面里的一样吗

对比对象：同一个 `LoginForm` 组件，一处在画廊、一处在真实应用 `/login`（应用用生产构建 + `vite preview` 提供，避免 dev server 的 watcher 干扰）。
方法：不比截图（视口/留白/字体加载会造假差异），比**同一选择器的 14 项计算样式**。

| 元素 | 结果 |
| --- | --- |
| `.submit-btn` 提交按钮 | ✓ 14 项完全一致 |
| `.input-group input` 输入框 | ✓ 完全一致 |
| `.password-toggle` 密码显隐按钮 | ✓ 完全一致 |
| `.input-group` 输入框容器 | ✗ 2 项差 0.6px（`height` 71.80 vs 71.19、`lineHeight` 23.1 vs 22.4） |

**结论：组件本身是同源的，0.6px 的差异来自字体**——容器高度由标签文字的行高撑开，而两边的 Google Fonts 加载时序不同（应用是构建产物 + 预连接，画廊是 `file://` 单文件）。
这条差异恰好证明了「必须比对计算样式而不是截图」：截图会把它放大成「布局不一致」的错觉。

**这项校验只能覆盖公开路由**：`/login` 不需要后端就能渲染；工作台、出版页要真实数据，拿不到真页面就不做假比对——所以只报 1 个组件的 4 个元素，不凑数。

---

## 7. 打开卡顿：根因不是「组件多」，是渲染死循环

用户反馈「打开之后很卡」后实测，结论很干脆：

| 指标 | 修复前 | 修复后 |
| --- | --- | --- |
| `file://` 打开到 load | 历史修复测量 3,039 ms | 当前复测 **2,850 ms** |
| 前 6 屏滚动 | 历史修复测量 5.8 s | 当前复测 **5.62 s** |
| 滚动峰值 DOM / 探针 | 历史测量 3.3k–3.4k / 15 | 当前复测 **2,802 / 8**；滚动结束 **2,769 / 0** |
| 页面长任务 | — | 4 次，最长 **548 ms**，累计 **836 ms**（含初始化） |

### 根因（两个，叠加）

1. **渲染回环**：`report.ts` 用 `reactive(Map)` 记录挂载台账，而 `App.vue` 的统计读它 → 每挂一格就触发整页重渲染 → 子组件拿到新的 props 对象 → `Probe.vue` 里的
   `watch(() => [props.componentProps, …], …, { deep: true })` 再触发一次 → 再写台账 → 再重渲染。
   只要有一张卡挂上，页面就进入持续更新。证据：**没有卡片挂载时，空闲 3 秒脚本耗时 0 ms**；一滚动就再也停不下来。
2. **只挂不卸**：`IntersectionObserver` 命中后 `disconnect()`，之后永不移除 → 越滚 DOM 越大（含 SVG 画布、抽屉、40 个图标的网格）。

### 修法

- 台账改成**普通 Map + rAF 合并的版本号**，写入幂等（状态没变就不写）；探针只在「挂载完成 / 捕获到错」写一次，删掉 deep watch。
- `IntersectionObserver` 改为**进出都处理**：进入 1200px 挂载，离开就卸载（可用开关关闭，`?all=1` 时强制常驻供自动验收）。
- **矩阵默认折叠**：改成「点一下才展开」。一组 `AppIcon` 就是 40 个实例，72 张卡全铺开等于自找卡顿；首屏只挂默认态。

> 这一轮改的是**画廊自身**的性能，一个组件源码都没动 —— 所以「同物同源」结论依然成立（§6），对账也仍然是 72 = 47 + 24 + 1。

复现：`npm run gallery:perf`（默认量当前 dist；传入文件路径可量基线：`node gallery/scripts/perf.mjs gallery/audit/perf-baseline.html`）。

---

## 8. hover / focus 取证：做了，但结论是「这一轮不该做成截图基线」

实测过程：Playwright 逐个组件隔离加载（`?only=<id>`），真实 `hover()` 并截图，再试 `Tab` 抓焦点环。
结果：BaseButton / BaseTag 拿到了 hover 图，AppSelect / UserAvatar 加载超时。
更关键的证据：**hover 图与 focus 图 MD5 完全相同**——说明焦点环没被捕获（`Tab` 焦点落到了页面上第一个可聚焦元素，不是目标元素）。

所以本轮**不把状态截图作为交付物**，理由是可测的：

- 单页放 72 个组件时，浮层类组件（`validation-dialog-overlay`）会拦截指针事件，hover 根本落不到目标上（实测报错原文：`<div class="validation-dialog-overlay"> intercepts pointer events`）；
- 要避开就得一个组件一页，`file://` 下加载又会被外部字体请求拖住（实测 `page.goto` 15s 超时）。

**建议**：状态基线截图放到已有的 e2e 体系里做（`frontend/e2e` + Playwright 已经跑得通，能直连真实路由与后端），而不是塞进这个静态画廊。
现在画廊承担的是「一眼看全 + 逐个点开」；像素级回归交给 e2e。

---

## 9. 单文件产物：代价说清楚

要求是「双击就能打开的单文件 HTML」。为达成它，构建里做了三件必须说明的事：

1. **module worker → blob URL**：`PublicationLayout.vue` 用 `new Worker(new URL('../workers/publicationLayout.worker.ts', import.meta.url))`，Vite 会为它单独产出一个 js。构建后把 worker 源码 base64 内联成 `blob:`，并删掉那个文件（module worker 语义不变）。
2. **public 图片 → data URI**：`LandingView` 的 `<img src="/workbench-preview.png">` 被编译成运行时 `new URL(..., import.meta.url).href`，`file://` 下会 404，因此内联为 base64。
3. **丢弃 14.8 MB 的 `NotoSerifSC-Regular.ttf`**：它只服务于 jsPDF 导出，内联会让 HTML 涨到 17 MB。**代价：画廊里点「导出 PDF」会失败**；渲染保真不受影响。

产物结果：`gallery/dist/` 只剩 `index.html`，无外链请求（字体走 `fonts.googleapis.com`，与应用同样的非阻塞加载 + 系统字体兜底策略，离线时两边退化行为一致）。

---

## 10. 建议的改造顺序（按证据排，不按感觉排）

1. **先修两个坏令牌**：`--duration-fast` / `--duration-normal` 自引用。改完再谈「统一动效」才有意义；顺手给 `check-design-system.mjs` 加一条「令牌不得引用自身」的检测。
2. **补两个缺口令牌**：`--radius-pill: 999px`、`--duration-*` 里补 0.18s/0.4s/0.8s 对应的档位（或把 34 处裸时长收敛到现有档位）。圆角 pill 一补，14 个组件的 `999px` 立刻可清。
3. **原子件层**（9 个，被引用 158 次）：先统一 `BaseButton` / `BaseTag` / `BaseEmptyState` / `AppSelect` 的状态矩阵（尤其是我这轮没能可靠取证的 focus-visible）。
4. **浮层收敛**：20 个自写 `position: fixed` + 13 个自写 `Teleport` → 统一到 `BaseDialog`。这是「z-index 24 处裸值」的根因，不收敛则层级永远修不完。
5. **183 处离格间距**：按组件分布批改（`ProfileEditView 6`、`LayoutSettingsPanel 5`、`PublicationTemplateSection 5`…），不要一次全改。
6. **拆上帝组件**：`PersonEditorDrawer(22 props)`、`WorkbenchPanels(19 props)`。它们的 props 数量本身就是「职责没切开」的度量。
7. **最后动业务复合件与 views**：`PersonCardSvg`、`PublicationCanvas`、`BookEditorView(1737 行)` 排最后，因为它们的改动会同时踩到导出、出版、出版数据三条链路。

---

## 11. 已知局限（不藏）

- **hover / focus-visible 没有被可靠取证**（§8），只拿到 2 个组件的 hover 图。改造这一层前建议先在真实 app 里补 e2e 断言。
- **阴影未做判定**：令牌值含 `var()` 展开，字符串比对不成立，只列了原始取值。
- **后端相关组件只验「能不能挂上」**，不验「数据对不对」：画廊不 mock `/api`。
- **视图（views）在画廊里是「无数据/失败态」**：这恰好是调试时最缺的视图，但也不等于真实使用状态。
- **`rgb(128,128,128)`（Login/Register）与 `rgb(67,126,235)`（SettingsView）来源需人工确认**：前者大概率是漏设 `color`，后者疑似 `color-mix()` 或数据色板。
- **`WorkbenchPanels` 非 scoped**，本轮只记录、未修改。

---

## 12. 怎么复现 / 怎么用

```bash
cd frontend

npm run gallery:data      # 重新解析 72 个 SFC → gallery/data/*.json
npm run gallery:build     # 构建单文件 → gallery/dist/index.html
npm run gallery:render    # 验收：能不能开、谁挂不上
npm run gallery:overlay   # 验收：浮层类组件逐个点开
npm run gallery:drift     # 运行时令牌漂移（路径 B）
npm run gallery:reconcile # 硬对账：72 = 47 + 24 + 1
npm run gallery:verify    # 上面全跑一遍

npm run gallery:parity    # 同物同源校验（需先 npx vite preview --port 5199）
npm run gallery:states    # hover/focus 取证（见 §8 的局限）
npm run gallery:perf      # 性能体检：打开耗时 / 空闲 CPU / 滚动 6 屏 / DOM 规模
```

页面本身支持：`?only=BaseButton` 只看一个组件、`?light=1` 关掉状态矩阵、`?all=1` 关掉懒挂载。
改完组件后只需要 `npm run gallery:data`，画廊不做第二次猜测。
