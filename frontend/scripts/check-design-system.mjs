#!/usr/bin/env node
/**
 * 归源 · 设计系统校验
 *
 * 拦截会让设计令牌体系失效的写法，防止问题复发。
 * 零依赖，直接扫描 src/**\/*.{vue,css}。
 *
 * 用法：
 *   node scripts/check-design-system.mjs
 *   node scripts/check-design-system.mjs --warn   # 只警告不退出非零
 *
 * 规则：
 *   1. no-undefined-token   引用了未定义的 CSS 变量
 *   2. no-token-fallback    对已定义的令牌写 fallback（fallback 永不生效，且会掩盖令牌值变更）
 *   3. no-offscale-spacing  padding/margin/gap 使用非 4px 尺度值
 *   4. no-offscale-radius   border-radius 使用非令牌圆角
 *   5. no-raw-duration      transition/animation 使用裸时长而非时长令牌
 *   6. no-black-shadow      box-shadow 使用纯黑 rgba(0,0,0,...) 而非品牌暖黑
 *   7. no-raw-zindex        裸 z-index 数值（应使用层级令牌）
 *   8. no-raw-overlay-blur  遮罩使用裸 blur() 半径（应使用 --overlay-blur）
 *   9. no-hardcoded-hex-in-vue-style  <style> 禁止硬编码 Hex
 *  10. no-raw-select        <template> 禁止裸 <select>
 *  11. no-split-classical-ui-copy  <template> 与 e2e/ 用例禁止回流割裂半文言文案
 *  12. no-arbitrary-radius-class  <template> 禁止 rounded-[...] 绕过圆角令牌
 *  13. no-deprecated-rounded-2xl  <template> 禁止废弃的 rounded-2xl 臃肿圆角
 */

import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const SCRIPT_DIR = fileURLToPath(new URL('.', import.meta.url))
const ROOT = join(SCRIPT_DIR, '..', 'src')
const WARN_ONLY = process.argv.includes('--warn')

/** 允许裸写的文件：令牌定义与兼容桥接本身 */
const TOKEN_FILES = new Set(['styles/tokens/design-tokens.css', 'styles/tokens/compat.css', 'styles/shadcn.css', 'styles/tone.css', 'styles/tone-tailwind.css', 'styles/tone-fonts.css'])

/**
 * 允许使用 fallback 的令牌。
 * 这些是 compat.css 的历史兼容名或组件局部作用域变量，
 * 保留 fallback 是为了在局部作用域未定义时退回到全局值，属于有意设计。
 */
const FALLBACK_ALLOWED = new Set([
  '--bg-panel',
  '--bg-panel-strong',
  '--bg-paper',
  '--bg-paper-raised',
  '--bg-shell',
  '--text-main',
  '--text-sub',
  '--text-soft',
  '--text-secondary',
  '--text-primary',
  '--text-muted',
  '--line-soft',
  '--border-color',
  '--accent-earth',
  '--accent-amber',
  '--accent-signal',
  '--accent-muted',
  '--accent-strong',
  '--accent-hover',
  '--accent-btn-bg',
  '--accent-btn-color',
  '--card-panel-fill',
  '--card-panel-stroke',
  '--card-name-fill',
  '--card-compact-name-fill',
  '--card-status-fill',
  '--card-detail-fill',
  '--card-inner-stroke',
  '--card-header-fill',
  '--card-selected-stroke',
  '--card-hover-fill',
  '--card-hover-stroke',
  '--tree-line-color',
  '--scrim-bg',
  '--editor-panel-bg',
  '--btn-primary-bg',
  '--btn-primary-color',
  '--btn-secondary-bg',
  '--btn-secondary-color',
  '--btn-secondary-border',
  '--feedback-bg',
  '--feedback-border',
  '--feedback-color',
  '--feedback-error-bg',
  '--feedback-error-border',
  '--feedback-error-color',
  '--canvas-grid-color',
  '--canvas-bg',
  '--minimap-bg',
  '--minimap-node',
  '--minimap-node-selected',
  '--workspace-bg',
  '--workspace-border',
  '--workspace-glow',
  '--shell-bg-image',
  '--filter-paper',
  '--control-shadow',
  '--panel-shadow',
  '--control-radius',
  '--panel-radius',
  '--surface',
  '--surface-alt',
  '--fill-secondary',
  '--fill-tertiary',
  '--bg-hover',
  '--bg-hover-light',
  '--divider',
  '--card-dark-bg',
  '--card-dark-color',
  '--workbench-panel-bg',
  '--workbench-panel-strong',
  '--workbench-panel-muted',
  '--workbench-line-soft',
  '--workbench-text-main',
  '--workbench-text-sub',
  '--workbench-text-soft',
  '--workbench-header-bg',
  '--workbench-header-border',
  '--workbench-header-shadow',
  '--workbench-accent-bg',
  '--workbench-accent-strong',
  '--workbench-accent-text',
  '--glass-border-highlight',
  '--glass-border-shadow',
  '--glass-seal-bg',
  '--glass-pill-bg',
  '--z-modal',
  '--z-overlay',
  '--z-popover',
  '--z-critical',
  '--text-copy-14',
  '--text-label-12',
  '--radius-sm',
  '--radius-md',
  '--radius-lg',
  '--radius-xl',
  '--radius-2xl',
  '--shadow-whisper',
  '--shadow-accent',
  '--shadow-sm',
  '--color-accent',
  '--color-accent-deep',
  '--color-accent-muted',
  '--color-neutral-1',
  '--color-neutral-2',
  '--color-neutral-3',
  '--color-neutral-4',
  '--color-neutral-6',
  '--color-neutral-7',
  '--color-neutral-8',
  '--color-neutral-9',
  '--color-neutral-10',
  '--color-card-fill',
  '--color-card-stroke',
  '--color-panel-bg',
  '--color-text-on-accent',
  '--color-error',
  '--color-warning',
  '--color-success',
  '--color-error-muted',
  '--color-shadow',
  '--ease-breath',
  '--duration-fast',
  '--duration-normal',
])

/** 允许的间距值（px）。1/2/6/10/14 是描边与紧凑场景的既有惯例，其余为 4px 尺度。 */
const ALLOWED_SPACING = new Set(['0', '1px', '2px', '4px', '6px', '8px', '10px', '12px', '14px', '16px', '20px', '24px', '28px', '32px', '40px', '48px', '64px', '80px', '96px', '100px', '120px'])

/** 允许的圆角值：五档令牌 + 胶囊 + 正圆 + 细线/滑块轨道的 1-2px */
const ALLOWED_RADIUS = new Set(['0', '50%', '999px', '9999px', 'inherit', '1px', '2px', '99px'])

/** 允许的裸时长：仅保留骨架/加载等与交互无关的循环动画 */
const ALLOWED_RAW_DURATIONS = new Set(['0.01ms', '1s', '1.2s', '1.5s', '1.6s', '1.8s', '2s', '4s', '7s', '12s', '15s', '0.7s', '0.8s', '0.6s'])

/** 允许的裸 z-index：局部层叠上下文内的相对值 */
const ALLOWED_RAW_ZINDEX = new Set(['0', '1', '2', '3', '4', '5', '10', '24', '25'])

/**
 * 割裂半文言文案：界面词表已统一，禁止回流。
 * 模板与 E2E 用例共用同一份词表，避免断言停在旧文案上。
 */
const LEGACY_COPY = /(?:落卷|誊录|谱主|协修|同修编委|无涯画布|延揽同修)/

/**
 * 允许纯黑阴影的场景：
 *   - inset 内阴影（凹槽、内发光）不存在品牌色语义
 *   - 落地页/命令面板的大面积浮起阴影，已在视觉上验证过
 */
const BLACK_SHADOW_ALLOWED_FILES = new Set(['views/LandingView.vue', 'components/CommandKPalette.vue', 'components/DarkModeToggle.vue', 'components/PublicationCard.vue', 'features/export/ExportDialog.vue', 'views/PublicationLayout.vue'])

function walk(dir) {
  const out = []
  for (const entry of readdirSync(dir)) {
    const p = join(dir, entry)
    if (statSync(p).isDirectory()) out.push(...walk(p))
    else if (/\.(vue|css)$/.test(entry)) out.push(p)
  }
  return out
}

/** 收集 E2E 用例文件（文案断言漂移会在 9 分钟的 E2E 里才暴露，这里提前拦住） */
function walkE2E(dir) {
  const out = []
  for (const entry of readdirSync(dir)) {
    const p = join(dir, entry)
    if (statSync(p).isDirectory()) out.push(...walkE2E(p))
    else if (/\.ts$/.test(entry)) out.push(p)
  }
  return out
}

/** 收集所有已定义的令牌名（含组件内局部定义） */
function collectDefinedTokens(files) {
  const defined = new Set()
  const defRe = /^\s*(--[a-zA-Z0-9-]+)\s*:/gm
  for (const file of files) {
    const content = readFileSync(file, 'utf8')
    for (const m of content.matchAll(defRe)) defined.add(m[1])
  }
  return defined
}

const files = walk(ROOT)
const definedTokens = collectDefinedTokens(files)

/** 运行时由 JS 注入的变量，不算缺失 */
const RUNTIME_TOKENS = new Set(['--lp-fill', '--grid-offset-x', '--grid-offset-y'])

const violations = []

function report(rule, file, line, text, base = ROOT) {
  violations.push({ rule, file: relative(base, file).replaceAll('\\', '/'), line, text: text.trim().slice(0, 110) })
}

for (const file of files) {
  const rel = relative(ROOT, file).replaceAll('\\', '/')
  const isTokenFile = TOKEN_FILES.has(rel)
  const content = readFileSync(file, 'utf8')
  const lines = content.split('\n')

  lines.forEach((lineText, index) => {
    const lineNo = index + 1
    if (lineText.trim().startsWith('*') || lineText.trim().startsWith('//')) return

    // 1. 未定义令牌
    for (const m of lineText.matchAll(/var\((--[a-zA-Z0-9-]+)/g)) {
      const name = m[1]
      if (!definedTokens.has(name) && !RUNTIME_TOKENS.has(name)) {
        report('no-undefined-token', file, lineNo, lineText)
      }
    }

    if (isTokenFile) return

    // 2. 令牌 fallback（令牌必然已定义，fallback 永不生效）
    //    仅拦截核心设计令牌；兼容层与局部作用域变量的 fallback 属于有意设计。
    for (const m of lineText.matchAll(/var\((--[a-zA-Z0-9-]+)\s*,/g)) {
      const name = m[1]
      if (definedTokens.has(name) && !FALLBACK_ALLOWED.has(name)) {
        report('no-token-fallback', file, lineNo, lineText)
      }
    }

    // 3. 非尺度间距
    const spacingMatch = lineText.match(/(?:padding|margin|gap)(?:-(?:top|right|bottom|left|inline|block))?\s*:\s*([^;{}]+)/)
    if (spacingMatch) {
      for (const m of spacingMatch[1].matchAll(/(?<![\w.-])(\d+)px\b/g)) {
        const value = `${m[1]}px`
        if (!ALLOWED_SPACING.has(value)) {
          report('no-offscale-spacing', file, lineNo, `${value}  ${lineText}`)
        }
      }
    }

    // 4. 非令牌圆角
    const radiusMatch = lineText.match(/border-radius:\s*([^;{}]+)/)
    if (radiusMatch && !radiusMatch[1].includes('var(')) {
      for (const m of radiusMatch[1].matchAll(/(?<![\w.-])(\d+(?:\.\d+)?)(px|%)/g)) {
        const value = `${m[1]}${m[2]}`
        if (!ALLOWED_RADIUS.has(value)) {
          report('no-offscale-radius', file, lineNo, `${value}  ${lineText}`)
        }
      }
    }

    // 5. 裸时长
    const durMatch = lineText.match(/(?:transition|animation)(?:-duration)?\s*:\s*([^;{}]+)/)
    if (durMatch && !durMatch[1].includes('var(--duration')) {
      for (const m of durMatch[1].matchAll(/(?<![\w.-])(\d+(?:\.\d+)?m?s)\b/g)) {
        if (!ALLOWED_RAW_DURATIONS.has(m[1])) {
          report('no-raw-duration', file, lineNo, `${m[1]}  ${lineText}`)
        }
      }
    }

    // 6. 纯黑硬阴影（inset 内阴影与已验证的大面积浮起除外）
    if (lineText.includes('box-shadow') && /rgba\(\s*0\s*,\s*0\s*,\s*0\s*,/.test(lineText)) {
      const isInset = /box-shadow:\s*inset/.test(lineText)
      if (!isInset && !BLACK_SHADOW_ALLOWED_FILES.has(rel)) {
        report('no-black-shadow', file, lineNo, lineText)
      }
    }

    // 7. 裸 z-index
    const zMatch = lineText.match(/z-index:\s*(-?\d+)\s*;/)
    if (zMatch && !ALLOWED_RAW_ZINDEX.has(zMatch[1])) {
      report('no-raw-zindex', file, lineNo, lineText)
    }

    // 8. 遮罩裸 blur（仅针对模态遮罩；卡片内局部覆盖层不属于此类）
    if (/(?:^|[.\s-])(?:\w*-)?(?:overlay|scrim)\b/i.test(lineText) && /backdrop-filter:[^;]*blur\(\s*\d+px\s*\)/.test(lineText)) {
      const isLocalOverlay = /position:\s*absolute/.test(lineText)
      if (!isLocalOverlay) {
        report('no-raw-overlay-blur', file, lineNo, lineText)
      }
    }
  })

  // 9, 10, 11. Vue 专项门禁：<style> 禁止硬编码 Hex，<template> 禁止裸 <select> 与割裂半文言 UI 文案
  if (file.endsWith('.vue')) {
    const raw = readFileSync(file, 'utf8')
    if (rel !== 'components/PersonCardSvg.vue') {
      for (const sm of raw.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/g)) {
        const startLine = raw.slice(0, sm.index).split('\n').length
        sm[0].split('\n').forEach((sLine, idx) => {
          const trimmed = sLine.trim()
          if (!trimmed.startsWith('/*') && !trimmed.startsWith('*') && /#[0-9a-fA-F]{3,8}\b/.test(trimmed)) {
            report('no-hardcoded-hex-in-vue-style', file, startLine + idx, trimmed)
          }
        })
      }
    }
    const tplMatch = raw.match(/<template\b[^>]*>([\s\S]*?)<\/template>/)
    if (tplMatch) {
      const startLine = raw.slice(0, tplMatch.index).split('\n').length
      tplMatch[0].split('\n').forEach((tLine, idx) => {
        const tLineNo = startLine + idx
        if (rel !== 'components/AppSelect.vue' && /<select\b/.test(tLine)) {
          report('no-raw-select', file, tLineNo, tLine.trim())
        }
        if (LEGACY_COPY.test(tLine)) {
          report('no-split-classical-ui-copy', file, tLineNo, tLine.trim())
        }
        if (/\brounded-\[/.test(tLine)) {
          report('no-arbitrary-radius-class', file, tLineNo, tLine.trim())
        }
        if (/\brounded-2xl\b/.test(tLine)) {
          report('no-deprecated-rounded-2xl', file, tLineNo, tLine.trim())
        }
      })
    }
  }
}

// 12. E2E 用例：文案断言必须跟随统一词表，禁止回到割裂半文言
const E2E_ROOT = join(ROOT, '..', 'e2e')
for (const file of walkE2E(E2E_ROOT)) {
  readFileSync(file, 'utf8')
    .split('\n')
    .forEach((lineText, index) => {
      if (lineText.trim().startsWith('//')) return
      if (LEGACY_COPY.test(lineText)) {
        report('no-split-classical-ui-copy', file, index + 1, lineText, join(ROOT, '..'))
      }
    })
}

if (violations.length === 0) {
  console.log('✓ 设计系统校验通过，无违规。')
  process.exit(0)
}

const byRule = new Map()
for (const v of violations) {
  if (!byRule.has(v.rule)) byRule.set(v.rule, [])
  byRule.get(v.rule).push(v)
}

console.log(`设计系统校验发现 ${violations.length} 处违规：\n`)
for (const [rule, list] of [...byRule.entries()].sort((a, b) => b[1].length - a[1].length)) {
  console.log(`── ${rule} (${list.length}) ──`)
  const byFile = new Map()
  for (const v of list) {
    if (!byFile.has(v.file)) byFile.set(v.file, [])
    byFile.get(v.file).push(v)
  }
  for (const [f, items] of [...byFile.entries()].sort((a, b) => b[1].length - a[1].length).slice(0, 6)) {
    console.log(`  ${f}`)
    for (const item of items.slice(0, 3)) {
      console.log(`    ${String(item.line).padStart(5)}: ${item.text}`)
    }
    if (items.length > 3) console.log(`    ... 另有 ${items.length - 3} 处`)
  }
  if (byFile.size > 6) console.log(`  ... 另有 ${byFile.size - 6} 个文件`)
  console.log('')
}

process.exit(WARN_ONLY ? 0 : 1)
