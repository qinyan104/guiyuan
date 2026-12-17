#!/usr/bin/env node
/**
 * 归源 · 前端组件契约提取（组件画廊 Phase A）
 *
 * 用项目自带的 vue/compiler-sfc 解析 src/**\/*.vue，不走正则猜模板：
 *   - props（含联合类型字面量取值、默认值、是否必填）
 *   - emits / slots / defineModel
 *   - 是否 scoped style、样式行数
 *   - 外部依赖（router / pinia / api / 必填 props）
 *   - 引用到的设计令牌、以及绕过令牌的裸值（静态扫描路径 A）
 *   - 反向引用计数（谁在用它）
 *
 * 产出：gallery/data/components.json
 *
 * 用法：
 *   node scripts/extract-components.mjs
 *   node scripts/extract-components.mjs --check   # 只校验产物是否与源码同步
 */

import { readFileSync, readdirSync, statSync, writeFileSync, mkdirSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parse } from 'vue/compiler-sfc'

const SCRIPT_DIR = fileURLToPath(new URL('.', import.meta.url))
const SRC_ROOT = resolve(SCRIPT_DIR, '..', 'src')
const REPO_SRC = resolve(SCRIPT_DIR, '..', 'src')
const OUT_DIR = resolve(SCRIPT_DIR, '..', 'gallery', 'data')
const OUT_FILE = join(OUT_DIR, 'components.json')
const TOKENS_FILE = join(OUT_DIR, 'tokens.json')

/* ═══════════════════════════════════════════════════════════════
   分层：按「改造影响半径」而不是按文件夹
   ═══════════════════════════════════════════════════════════════ */

export const LAYERS = [
  {
    id: 'atom',
    title: '原子件',
    note: '单一职责、可脱离业务独立渲染。改造收益最大、波及面最广：改一个等于改全站。',
  },
  {
    id: 'overlay',
    title: '浮层与反馈',
    note: 'dialog / toast / 确认 / 空态 / 命令面板。焦点陷阱、层级 z-index、遮罩一致性集中在这里。',
  },
  {
    id: 'form',
    title: '表单与控制',
    note: '输入、选择、缩放、根节点选择。校验态、错误提示、键盘可达性集中在这里。',
  },
  {
    id: 'composite',
    title: '业务复合件',
    note: '家谱画布、人物卡、出版、协作。承载领域语义，改造风险最高，通常最后动。',
  },
  {
    id: 'view',
    title: '页面级视图',
    note: 'views/ 与 App.vue。复合件的真实用法与最多临时样式都在这里，是「漂移」的源头。',
  },
]

const LAYER_OF = {
  // 原子件
  BaseButton: 'atom',
  BaseTag: 'atom',
  AppIcon: 'atom',
  AppSelect: 'atom',
  UserAvatar: 'atom',
  BaseEmptyState: 'atom',
  FeedbackStrip: 'atom',
  AccountStatusState: 'atom',
  DarkModeToggle: 'atom',
  // 浮层与反馈
  BaseDialog: 'overlay',
  ConfirmDialog: 'overlay',
  ToastHost: 'overlay',
  ValidationDialog: 'overlay',
  PersonConflictDialog: 'overlay',
  CommandKPalette: 'overlay',
  KinshipCalculatorDialog: 'overlay',
  LexiconSwitcher: 'overlay',
  ThemeSelector: 'overlay',
  ExportDialog: 'overlay',
  GedcomImportDialog: 'overlay',
  // 表单与控制
  LoginForm: 'form',
  RegisterForm: 'form',
  AdminUserCreateForm: 'form',
  ShareLinkManager: 'form',
  CollaboratorInvitePanel: 'form',
  SelectionZoomBar: 'form',
  SubtreeRootSelector: 'form',
  // 业务复合件
  PersonCardSvg: 'composite',
  PersonEditorDrawer: 'composite',
  PersonBasicInfoSection: 'composite',
  PersonRelativesSection: 'composite',
  PersonAccountsHeader: 'composite',
  PersonClaimManager: 'composite',
  PublicationCard: 'composite',
  PublicationCanvas: 'composite',
  PublicationArchiveSection: 'composite',
  PublicationTemplateSection: 'composite',
  PoeticHeader: 'composite',
  WorkbenchHeader: 'composite',
  WorkbenchPanels: 'composite',
  CanvasToolbar: 'composite',
  HistoryPanel: 'composite',
  BranchMountManager: 'composite',
  BranchSyncPanel: 'composite',
  CollaboratorList: 'composite',
  CollaboratorManager: 'composite',
  CollaboratorRoleGuide: 'composite',
  GlobalSearch: 'composite',
  LayoutSettingsPanel: 'composite',
  ValidationPanel: 'composite',
}

/* ═══════════════════════════════════════════════════════════════
   小工具
   ═══════════════════════════════════════════════════════════════ */

function walk(dir, acc = []) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules') continue
    const full = join(dir, name)
    const st = statSync(full)
    if (st.isDirectory()) walk(full, acc)
    else if (name.endsWith('.vue') || name.endsWith('.ts')) acc.push(full)
  }
  return acc
}

/** 从 openIdx 指向的 '<' / '(' / '{' 起，找到配对的结束下标（含嵌套、跳过字符串与注释） */
function scanBalanced(text, openIdx) {
  const open = text[openIdx]
  const close = { '<': '>', '(': ')', '{': '}', '[': ']' }[open]
  let depth = 0
  let quote = null
  for (let i = openIdx; i < text.length; i += 1) {
    const ch = text[i]
    if (quote) {
      if (ch === '\\') i += 1
      else if (ch === quote) quote = null
      continue
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      quote = ch
      continue
    }
    if (text.startsWith('//', i)) {
      const nl = text.indexOf('\n', i)
      if (nl === -1) return -1
      i = nl
      continue
    }
    if (text.startsWith('/*', i)) {
      const end = text.indexOf('*/', i)
      if (end === -1) return -1
      i = end + 1
      continue
    }
    // 模板字面量 / 泛型里的箭头函数 `=>` 会在 depth 0 出现 '>'，靠 depth 判断已足够
    if (ch === open) depth += 1
    else if (ch === close) {
      depth -= 1
      if (depth === 0) return i
    }
  }
  return -1
}

/** 在顶层分隔符处切分（默认按换行 + 分号） */
function splitTopLevel(body, separators = ['\n', ';']) {
  const parts = []
  let start = 0
  let depth = 0
  let quote = null
  for (let i = 0; i < body.length; i += 1) {
    const ch = body[i]
    if (quote) {
      if (ch === '\\') i += 1
      else if (ch === quote) quote = null
      continue
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      quote = ch
      continue
    }
    if (ch === '{' || ch === '(' || ch === '[' || ch === '<') depth += 1
    else if (ch === '}' || ch === ')' || ch === ']' || (ch === '>' && body[i - 1] !== '=')) depth -= 1
    else if (depth === 0 && separators.includes(ch)) {
      parts.push(body.slice(start, i))
      start = i + 1
    }
  }
  parts.push(body.slice(start))
  return parts.map(p => p.trim()).filter(Boolean)
}

/** 顶层按逗号切分（对象字面量用） */
function splitTopLevelCommas(body) {
  return splitTopLevel(body, [','])
}

/** 从 from 起找到第一个括号（generic '<' 或 call '('），指向括号本身 */
function firstBracketAfter(text, from) {
  for (let i = from; i < text.length; i += 1) {
    const ch = text[i]
    if (ch === '<' || ch === '(' || ch === '[' || ch === '{') return i
    if (!/\s/.test(ch)) return -1
  }
  return -1
}

/** 找到 keyword 后面的括号下标（keyword 不含括号本身） */
function findCallOpen(text, keyword) {
  const idx = text.indexOf(keyword)
  if (idx === -1) return -1
  return firstBracketAfter(text, idx + keyword.length)
}

/** 去掉类型表达式尾部的行注释 */
function stripLineComment(text) {
  let quote = null
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]
    if (quote) {
      if (ch === '\\') i += 1
      else if (ch === quote) quote = null
      continue
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      quote = ch
      continue
    }
    if (ch === '/' && text[i + 1] === '/') return text.slice(0, i)
  }
  return text
}

const STRING_LITERAL_RE = /'([^'\\]*)'|"([^"\\]*)"/g

function literalsIn(typeText) {
  const out = []
  for (const m of typeText.matchAll(STRING_LITERAL_RE)) {
    out.push(m[1] ?? m[2])
  }
  return [...new Set(out)]
}

/* ═══════════════════════════════════════════════════════════════
   解析 defineProps / withDefaults / defineEmits / defineModel
   ═══════════════════════════════════════════════════════════════ */

function stripLeadingComment(chunk) {
  let doc = ''
  let rest = chunk.trim()
  const m = rest.match(/^\/\*\*([\s\S]*?)\*\/\s*/)
  if (m) {
    doc = m[1]
      .split('\n')
      .map(l => l.replace(/^\s*\*\s?/, '').trim())
      .filter(Boolean)
      .join(' ')
    rest = rest.slice(m[0].length)
  }
  return { doc, rest }
}

function parseTypeProps(typeBody) {
  const props = []
  for (const rawChunk of splitTopLevel(typeBody)) {
    const { doc, rest } = stripLeadingComment(rawChunk)
    const m = rest.match(/^([A-Za-z_$][\w$]*)\s*(\?)?\s*:\s*([\s\S]+)$/)
    if (!m) continue
    const [, name, optional, rawType] = m
    const type = stripLineComment(rawType).replace(/\s+/g, ' ').trim().replace(/;$/, '')
    props.push({
      name,
      type,
      required: !optional,
      values: literalsIn(type),
      doc,
      default: undefined,
      defaultSource: undefined,
    })
  }
  return props
}

function parseRuntimeProps(runtimeBody) {
  const props = []
  for (const chunk of splitTopLevelCommas(runtimeBody)) {
    const { doc, rest } = stripLeadingComment(chunk)
    const m = rest.match(/^([A-Za-z_$][\w$]*)\s*:\s*([\s\S]+)$/)
    if (!m) continue
    const [, name, spec] = m
    const typeMatch = spec.match(/type\s*:\s*([^,}]+)/)
    const defaultValue = spec.match(/default\s*:\s*([^,}]+)/)
    const required = /required\s*:\s*true/.test(spec)
    const type = typeMatch ? typeMatch[1].trim() : 'unknown'
    props.push({
      name,
      type,
      required,
      values: literalsIn(type),
      doc,
      default: defaultValue ? defaultValue[1].trim() : undefined,
      defaultSource: undefined,
    })
  }
  return props
}

function parseLiteralValue(raw) {
  const text = raw.trim()
  if (text === 'true') return true
  if (text === 'false') return false
  if (text === 'null') return null
  if (text === 'undefined') return undefined
  const s = text.match(/^'([^']*)'$/) || text.match(/^"([^"]*)"$/)
  if (s) return s[1]
  if (/^-?\d+(\.\d+)?$/.test(text)) return Number(text)
  return { source: text }
}

function applyDefaults(props, defaultsBody) {
  for (const chunk of splitTopLevelCommas(defaultsBody)) {
    const m = chunk.match(/^([A-Za-z_$][\w$]*)\s*:\s*([\s\S]+)$/)
    if (!m) continue
    const [, name, rawValue] = m
    const target = props.find(p => p.name === name)
    if (!target) continue
    const value = parseLiteralValue(rawValue)
    if (value && typeof value === 'object' && 'source' in value) {
      target.defaultSource = value.source
    } else {
      target.default = value
    }
  }
}

function parseEmitsEmits(text) {
  const idx = text.indexOf('defineEmits')
  if (idx === -1) return { emits: [], hasEmits: false }
  const open = findCallOpen(text, 'defineEmits')
  if (open === -1) return { emits: [], hasEmits: false }
  const close = scanBalanced(text, open)
  if (close === -1) return { emits: [], hasEmits: false }
  const body = text.slice(open + 1, close)
  const names = new Set()
  for (const m of body.matchAll(/['"]([\w:.@-]+)['"]/g)) names.add(m[1])
  const emits = [...names].map(name => ({ name, payload: '' }))
  return { emits, hasEmits: true }
}

function parseModels(text) {
  const models = []
  const re = /defineModel/g
  let m
  while ((m = re.exec(text)) !== null) {
    const open = text.indexOf('(', m.index)
    const close = scanBalanced(text, open)
    const body = close > open ? text.slice(open + 1, close) : ''
    const nameMatch = body.match(/^\s*['"]([\w-]+)['"]/)
    models.push(nameMatch ? nameMatch[1] : 'modelValue')
  }
  return [...new Set(models)]
}

/* ═══════════════════════════════════════════════════════════════
   样式 / 模板审计（静态扫描路径 A）
   ═══════════════════════════════════════════════════════════════ */

const TOKEN_RE = /var\(\s*(--[\w-]+)/g
const HEX_RE = /#[0-9a-fA-F]{3,8}\b/g
const RGBA_BLACK_RE = /rgba?\(\s*0\s*,\s*0\s*,\s*0\b/g
const ZINDEX_RAW_RE = /z-index\s*:\s*(-?\d+)/g
const DURATION_RAW_RE = /(?:transition|animation)[^;{}]*?(\d*\.?\d+)(m?s)\b/g
const SPACING_RAW_RE = /(?:padding|margin|gap|row-gap|column-gap)(?:-top|-right|-bottom|-left)?\s*:\s*([^;{}]+);/g
const OVERLAY_BLUR_RE = /blur\(\s*(\d+)(px)\s*\)/g
const SELECT_RE = /<select\b/g
const RADIUS_RAW_RE = /border-radius\s*:\s*(\d+)px/g

function collectTokens(text) {
  const set = new Set()
  for (const m of text.matchAll(TOKEN_RE)) set.add(m[1])
  return [...set].sort()
}

function collectRawValues(styleText, templateText) {
  const raw = { hex: [], rgbaBlack: [], zIndex: [], duration: [], spacing: [], blur: [], radius: [] }
  for (const m of styleText.matchAll(HEX_RE)) raw.hex.push(m[0])
  for (const m of styleText.matchAll(RGBA_BLACK_RE)) raw.rgbaBlack.push(m[0])
  for (const m of styleText.matchAll(ZINDEX_RAW_RE)) raw.zIndex.push(m[1])
  for (const m of styleText.matchAll(DURATION_RAW_RE)) raw.duration.push(`${m[1]}${m[2]}`)
  for (const m of styleText.matchAll(SPACING_RAW_RE)) {
    const value = m[1].trim()
    if (value.includes('var(')) continue
    for (const px of value.matchAll(/(-?\d*\.?\d+)px/g)) {
      const n = Number(px[1])
      if (n === 0 || n === 1) continue
      if (n % 4 === 0) continue
      raw.spacing.push(`${n}px`)
    }
  }
  for (const m of styleText.matchAll(RADIUS_RAW_RE)) {
    if (Number(m[1]) !== 0) raw.radius.push(`${m[1]}px`)
  }
  for (const m of styleText.matchAll(OVERLAY_BLUR_RE)) {
    if (Number(m[1]) !== 0) raw.blur.push(`${m[1]}${m[2]}`)
  }
  const uniq = v => [...new Set(v)]
  for (const key of Object.keys(raw)) raw[key] = uniq(raw[key])
  raw.hasPlainSelect = SELECT_RE.test(templateText)
  return raw
}

/* ═══════════════════════════════════════════════════════════════
   依赖分析
   ═══════════════════════════════════════════════════════════════ */

const IMPORT_RE = /^\s*import\s+(?:([\w$]+)\s*,\s*)?(?:\{([^}]*)\}|([\w$]+))?\s*(?:from\s*)?['"]([^'"]+)['"]/gm

function parseImports(scriptText) {
  const out = []
  for (const m of scriptText.matchAll(IMPORT_RE)) {
    const [, defaultAndNamed, named, bare, spec] = m
    out.push({
      spec,
      names: [
        ...(defaultAndNamed ? [defaultAndNamed] : []),
        ...(named ? named.split(',').map(s => s.trim().split(/\s+as\s+/).pop()).filter(Boolean) : []),
        ...(bare ? [bare] : []),
      ].filter(Boolean),
    })
  }
  return out
}

function classifyImports(imports) {
  const components = []
  const deps = new Set()
  for (const imp of imports) {
    if (imp.spec.endsWith('.vue')) {
      components.push({
        name: imp.spec.split('/').pop().replace(/\.vue$/, ''),
        path: imp.spec,
      })
      continue
    }
    if (imp.spec === 'vue') continue
    if (imp.spec === 'vue-router') {
      deps.add('vue-router')
      continue
    }
    if (imp.spec.includes('/api/')) {
      deps.add('api')
      continue
    }
    if (imp.spec.includes('/stores/')) {
      deps.add('pinia store')
      continue
    }
    if (imp.spec.includes('/composables/')) {
      deps.add('composable')
      continue
    }
    if (imp.spec.includes('/lib/')) {
      deps.add('lib')
      continue
    }
    if (imp.spec.includes('/data/') || imp.spec.includes('/sample')) {
      deps.add('sample data')
      continue
    }
    if (imp.spec.includes('/types/')) {
      deps.add('types')
      continue
    }
    // 第三方包
    deps.add(imp.spec.split('/')[0])
  }
  return { components, deps: [...deps].sort() }
}

/* ═══════════════════════════════════════════════════════════════
   主流程
   ═══════════════════════════════════════════════════════════════ */

/* ═══════════════════════════════════════════════════════════════
   设计令牌清单（供画廊渲染色卡/尺度尺，也充当运行时漂移的白名单）
   ═══════════════════════════════════════════════════════════════ */

const TOKEN_GROUPS = [
  { id: 'color', label: '颜色', match: /^--color-/ },
  { id: 'space', label: '间距', match: /^--space-/ },
  { id: 'radius', label: '圆角', match: /^--radius-/ },
  { id: 'shadow', label: '阴影', match: /^--shadow-/ },
  { id: 'duration', label: '时长', match: /^--duration-/ },
  { id: 'ease', label: '缓动', match: /^--ease-/ },
  { id: 'z', label: '层级', match: /^--z-/ },
  { id: 'type', label: '字体与字号', match: /^--(font-|text-)/ },
  { id: 'overlay', label: '遮罩', match: /^--overlay-/ },
  { id: 'misc', label: '其他', match: /^--/ },
]

function buildTokens() {
  const css = readFileSync(resolve(SCRIPT_DIR, '..', 'src', 'styles', 'tokens', 'design-tokens.css'), 'utf8')
  const compat = readFileSync(resolve(SCRIPT_DIR, '..', 'src', 'styles', 'tokens', 'compat.css'), 'utf8')
  const declRe = /(--[\w-]+)\s*:\s*([^;]+);/g
  const first = new Map()
  for (const m of css.matchAll(declRe)) {
    if (!first.has(m[1])) first.set(m[1], m[2].replace(/\s+/g, ' ').trim())
  }
  const compatNames = new Set([...compat.matchAll(declRe)].map(m => m[1]))

  const problems = []
  for (const [name, value] of first) {
    if (value === `var(${name})`) {
      problems.push({ token: name, issue: 'self-reference', detail: `--${name.replace(/^--/, '')} 被定义为 var(${name})，在计算值阶段必定失效` })
    }
  }

  const items = [...first.entries()].map(([name, value]) => ({
    name,
    value,
    compat: compatNames.has(name),
    group: (TOKEN_GROUPS.find(g => g.match.test(name)) ?? TOKEN_GROUPS[TOKEN_GROUPS.length - 1]).id,
  }))

  const groups = TOKEN_GROUPS.map(g => ({
    id: g.id,
    label: g.label,
    items: items.filter(i => i.group === g.id),
  })).filter(g => g.items.length)

  return { total: items.length, groups, items, problems }
}

function build() {
  const allFiles = walk(SRC_ROOT)
  const vueFiles = allFiles.filter(f => f.endsWith('.vue')).sort()

  // 反向引用计数（含 .ts，比如 router 引 view）
  const importers = new Map()
  for (const file of allFiles) {
    const text = readFileSync(file, 'utf8')
    const rel = relative(REPO_SRC, file).split('\\').join('/')
    for (const m of text.matchAll(/from\s+['"]([^'"]+\.vue)['"]/g)) {
      const target = m[1]
      const base = target.split('/').pop().replace(/\.vue$/, '')
      if (!importers.has(base)) importers.set(base, new Map())
      const map = importers.get(base)
      map.set(rel, (map.get(rel) ?? 0) + 1)
    }
  }

  const items = []
  for (const file of vueFiles) {
    const source = readFileSync(file, 'utf8')
    const relPath = relative(resolve(SCRIPT_DIR, '..'), file).split('\\').join('/')
    const { descriptor, errors } = parse(source, { filename: file })
    if (errors.length) {
      console.error(`[parse error] ${relPath}: ${errors[0].message}`)
    }
    const scriptContent = [descriptor.script?.content ?? '', descriptor.scriptSetup?.content ?? ''].join('\n')
    const templateContent = descriptor.template?.content ?? ''
    const styleContent = descriptor.styles.map(s => s.content).join('\n')

    // props
    let props = []
    let defaultsApplied = false
    const genericOpen = findCallOpen(scriptContent, 'defineProps')
    if (genericOpen !== -1 && scriptContent[genericOpen] === '<') {
      const genericClose = scanBalanced(scriptContent, genericOpen)
      if (genericClose !== -1) {
        let typeBody = scriptContent.slice(genericOpen + 1, genericClose).trim()
        // 去掉 props 类型的外层对象字面量，否则 splitTopLevel 会一直停在 depth 1
        if (typeBody.startsWith('{') && typeBody.endsWith('}')) typeBody = typeBody.slice(1, -1)
        props = parseTypeProps(typeBody)
      }
    } else {
      const runtimeOpen = findCallOpen(scriptContent, 'defineProps')
      if (runtimeOpen !== -1 && scriptContent[runtimeOpen] === '(') {
        const runtimeClose = scanBalanced(scriptContent, runtimeOpen)
        if (runtimeClose !== -1) {
          props = parseRuntimeProps(scriptContent.slice(runtimeOpen + 1, runtimeClose))
        }
      }
    }

    // withDefaults
    const wdOpen = findCallOpen(scriptContent, 'withDefaults')
    if (wdOpen !== -1) {
      const wdClose = scanBalanced(scriptContent, wdOpen)
      if (wdClose !== -1) {
        const args = splitTopLevelCommas(scriptContent.slice(wdOpen + 1, wdClose))
        const last = args[args.length - 1] ?? ''
        if (last.trim().startsWith('{')) {
          applyDefaults(props, last.trim().slice(1, -1))
          defaultsApplied = true
        }
      }
    }

    const { emits, hasEmits } = parseEmitsEmits(scriptContent)
    const models = parseModels(scriptContent)

    // slots（模板 + defineSlots）
    const slots = new Set()
    for (const m of templateContent.matchAll(/<slot([^>]*)>/g)) {
      const attrs = m[1]
      const nameMatch = attrs.match(/name\s*=\s*"([^"]+)"/)
      slots.add(nameMatch ? nameMatch[1] : 'default')
    }
    if (/defineSlots/.test(scriptContent)) slots.add('(defineSlots)')

    const imports = parseImports(scriptContent)
    const { components: childComponents, deps } = classifyImports(imports)

    const hardDeps = []
    if (deps.includes('vue-router') || /<router-link|<RouterLink/i.test(templateContent)) hardDeps.push('vue-router')
    if (deps.includes('pinia store')) hardDeps.push('pinia')
    if (deps.includes('api')) hardDeps.push('api')
    if (/useRoute\(|useRouter\(/.test(scriptContent)) hardDeps.push('vue-router')
    const requiredProps = props.filter(p => p.required && p.default === undefined && !p.defaultSource)
    if (requiredProps.length) hardDeps.push(`required props: ${requiredProps.map(p => p.name).join(', ')}`)
    if (/window\.|globalThis\.window/.test(scriptContent)) hardDeps.push('window')

    const tokens = collectTokens(`${styleContent}\n${templateContent}\n${scriptContent}`)
    const raw = collectRawValues(styleContent, templateContent)

    // 组件名以文件名为准
    const fileName = relPath.split('/').pop().replace(/\.vue$/, '')
    const usedBy = [...(importers.get(fileName) ?? new Map()).entries()]
      .map(([f, count]) => ({ file: f, count }))
      .sort((a, b) => b.count - a.count)

    const layer = LAYER_OF[fileName] ?? (relPath.includes('/views/') || fileName === 'App' ? 'view' : 'composite')

    items.push({
      id: fileName,
      file: relPath,
      absFile: file.split('\\').join('/'),
      layer,
      lines: source.split('\n').length,
      scriptLines: scriptContent.split('\n').length,
      styleLines: styleContent.split('\n').length,
      templateLines: templateContent.split('\n').length,
      hasScopedStyle: descriptor.styles.some(s => s.scoped),
      styleBlocks: descriptor.styles.length,
      teleports: /<Teleport\b/.test(templateContent),
      positionFixed: /position\s*:\s*fixed/.test(styleContent),
      rootTag: (templateContent.match(/^\s*<([a-zA-Z][\w-]*)/) || [])[1] ?? 'template',
      props,
      defaultsApplied,
      emits,
      hasEmits,
      models,
      slots: [...slots],
      childComponents,
      deps,
      hardDeps: [...new Set(hardDeps)],
      tokens,
      rawValues: raw,
      usedBy,
      usedByCount: usedBy.reduce((sum, u) => sum + u.count, 0),
    })
  }

  // 展开 type 里的对象字面量形状，供 harness 生成占位数据
  const byLayer = {}
  for (const layer of LAYERS) byLayer[layer.id] = []
  for (const item of items) byLayer[item.layer]?.push(item.id)

  return {
    schemaVersion: 1,
    generatedBy: 'frontend/scripts/extract-components.mjs',
    sourceRoot: 'frontend/src',
    layers: LAYERS.map(l => ({ ...l, items: byLayer[l.id] ?? [] })),
    counts: {
      total: items.length,
      byLayer: Object.fromEntries(Object.entries(byLayer).map(([k, v]) => [k, v.length])),
      withProps: items.filter(i => i.props.length > 0).length,
      withEmits: items.filter(i => i.emits.length > 0).length,
      scopedStyle: items.filter(i => i.hasScopedStyle).length,
      needsRouter: items.filter(i => i.hardDeps.includes('vue-router')).length,
      needsPinia: items.filter(i => i.hardDeps.includes('pinia')).length,
      needsApi: items.filter(i => i.hardDeps.includes('api')).length,
      withRequiredProps: items.filter(i => i.hardDeps.some(d => d.startsWith('required props'))).length,
    },
    items,
  }
}

const data = build()
const tokens = buildTokens()

if (process.argv.includes('--check')) {
  const prev = JSON.parse(readFileSync(OUT_FILE, 'utf8'))
  const strip = d => JSON.stringify({ items: d.items.map(i => [i.id, i.props, i.emits]) })
  if (strip(prev) !== strip(data)) {
    console.error('components.json 与源码不同步，请重新运行 node scripts/extract-components.mjs')
    process.exit(1)
  }
  console.log('components.json 与源码同步')
} else {
  mkdirSync(OUT_DIR, { recursive: true })
  writeFileSync(OUT_FILE, `${JSON.stringify(data, null, 2)}\n`, 'utf8')
  writeFileSync(TOKENS_FILE, `${JSON.stringify(tokens, null, 2)}\n`, 'utf8')
  console.log(`已写入 ${relative(resolve(SCRIPT_DIR, '..'), OUT_FILE)} / tokens.json`)
  console.log(`设计令牌：${tokens.total} 个（${tokens.groups.map(g => `${g.label} ${g.items.length}`).join(' / ')}）`)
  if (tokens.problems.length) {
    console.log(`令牌问题：${tokens.problems.length} 处`)
    for (const p of tokens.problems) console.log(`  ✗ ${p.token} — ${p.issue}`)
  }
  console.log(`共 ${data.counts.total} 个 .vue`)
  for (const layer of data.layers) {
    console.log(`  ${layer.title}: ${layer.items.length}`)
  }
  console.log(
    `契约覆盖：props ${data.counts.withProps} / emits ${data.counts.withEmits} / scoped ${data.counts.scopedStyle}`,
  )
  console.log(
    `挂载负担：router ${data.counts.needsRouter} / pinia ${data.counts.needsPinia} / api ${data.counts.needsApi} / 必填props ${data.counts.withRequiredProps}`,
  )
}
