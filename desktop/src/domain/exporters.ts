import {
  computeGenerationMap,
  DEFAULT_PUBLICATION_SETTINGS,
  DRAFT_PACKAGE_VERSION,
  formatValidationIssues,
  layoutPublication,
  normalizeSettings,
  validatePublicationData,
  validateSettings,
  type DraftPackage,
  type PublicationData,
  type PublicationSettings,
} from '@guiyuan/core'
import { redactLivingPeople } from './operations'

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function buildPublicationSvg(
  publication: PublicationData,
  settings: PublicationSettings,
  options?: { redactLiving?: boolean },
): string {
  const source = options?.redactLiving ? redactLivingPeople(publication) : publication
  const layout = layoutPublication(source, settings)
  const width = Math.max(layout.width, 640)
  const height = Math.max(layout.height, 420)

  const linesMarkup = layout.lines
    .map(
      line =>
        `<line x1="${line.x1}" y1="${line.y1}" x2="${line.x2}" y2="${line.y2}" stroke="${
          line.type === 'spousal' ? '#94a3b8' : '#64748b'
        }" stroke-width="${line.type === 'spousal' ? 2 : 1.5}" stroke-linecap="round" />`,
    )
    .join('\n')

  const cardsMarkup = layout.cards
    .map(card => {
      const person = source.people[card.personId]
      if (!person) return ''
      const accent = person.gender === 'male' ? '#2563eb' : person.gender === 'female' ? '#db2777' : '#64748b'
      const dates = [person.birth, person.death].filter(Boolean).join(' – ')
      return `<g transform="translate(${card.x}, ${card.y})">
        <rect width="${card.width}" height="${card.height}" rx="12" fill="#ffffff" stroke="#e2e8f0" stroke-width="1.5" />
        <rect width="${card.width}" height="6" rx="3" fill="${accent}" />
        <text x="${card.width / 2}" y="${Math.min(48, card.height * 0.38)}" text-anchor="middle" font-size="16" font-weight="600" fill="#0f172a">${escapeXml(person.name)}</text>
        ${
          dates
            ? `<text x="${card.width / 2}" y="${Math.min(74, card.height * 0.58)}" text-anchor="middle" font-size="12" fill="#64748b">${escapeXml(dates)}</text>`
            : ''
        }
      </g>`
    })
    .join('\n')

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" style="background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'PingFang SC','Microsoft YaHei',sans-serif">
  <g class="lines">${linesMarkup}</g>
  <g class="cards">${cardsMarkup}</g>
</svg>`
}

export function buildStandaloneHtmlShare(
  publication: PublicationData,
  settings: PublicationSettings,
  options?: { redactLiving?: boolean },
): string {
  const svg = buildPublicationSvg(publication, settings, options)
  const title = escapeXml(publication.title || '归源族谱')
  const subtitle = escapeXml(publication.subtitle || '只读离线分享版')
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${title}</title>
  <style>
    html,body{margin:0;height:100%;background:#f8fafc;color:#0f172a;font-family:-apple-system,BlinkMacSystemFont,'PingFang SC','Microsoft YaHei',sans-serif;overflow:hidden}
    header{position:fixed;top:12px;left:16px;z-index:10;background:rgba(255,255,255,.92);backdrop-filter:blur(8px);border:1px solid #e2e8f0;border-radius:12px;padding:10px 16px;box-shadow:0 4px 16px rgba(15,23,42,.08)}
    header h1{margin:0;font-size:16px}
    header p{margin:2px 0 0;font-size:12px;color:#64748b}
    #stage{width:100%;height:100%;cursor:grab;display:flex;align-items:center;justify-content:center}
    #stage:active{cursor:grabbing}
    #canvas-wrap{transform-origin:0 0}
  </style>
</head>
<body>
  <header>
    <h1>${title}</h1>
    <p>${subtitle}${options?.redactLiving ? ' · 已开启在世成员隐私脱敏' : ''} · 滚轮缩放 / 拖拽浏览</p>
  </header>
  <div id="stage"><div id="canvas-wrap">${svg}</div></div>
  <script>
    const wrap=document.getElementById('canvas-wrap'),stage=document.getElementById('stage');
    let scale=0.85,tx=40,ty=80,dragging=false,sx=0,sy=0;
    const render=()=>{wrap.style.transform='translate('+tx+'px,'+ty+'px) scale('+scale+')'};
    render();
    stage.addEventListener('wheel',e=>{e.preventDefault();scale=Math.min(2.5,Math.max(0.2,scale*(e.deltaY<0?1.1:0.9)));render()},{passive:false});
    stage.addEventListener('mousedown',e=>{dragging=true;sx=e.clientX-tx;sy=e.clientY-ty});
    window.addEventListener('mousemove',e=>{if(!dragging)return;tx=e.clientX-sx;ty=e.clientY-sy;render()});
    window.addEventListener('mouseup',()=>{dragging=false});
  </script>
</body>
</html>`
}

export function buildPublicationMarkdownDraft(publication: PublicationData): string {
  const genMap = computeGenerationMap(publication)
  const byGen = new Map<number, string[]>()
  for (const [personId, gen] of genMap.entries()) {
    const list = byGen.get(gen) ?? []
    list.push(personId)
    byGen.set(gen, list)
  }

  const lines: string[] = [
    `# ${publication.title || '未命名族谱'}`,
    publication.subtitle ? `> ${publication.subtitle}` : '',
    '',
    `共收录 **${Object.keys(publication.people).length}** 位成员，**${byGen.size}** 个世代。`,
    '',
  ]

  const sortedGens = Array.from(byGen.keys()).sort((a, b) => a - b)
  for (const gen of sortedGens) {
    lines.push(`## 第 ${gen} 世`)
    lines.push('')
    for (const pid of byGen.get(gen) ?? []) {
      const p = publication.people[pid]
      if (!p) continue
      const genderLabel = p.gender === 'male' ? '男' : p.gender === 'female' ? '女' : '未知'
      const span = [p.birth, p.death].filter(Boolean).join(' – ')
      const meta = [genderLabel, span, p.note].filter(Boolean).join(' · ')
      lines.push(`- **${p.name}**${meta ? `（${meta}）` : ''}`)
    }
    lines.push('')
  }
  return lines.join('\n')
}

export function serializeDraftPackage(
  publication: PublicationData,
  settings: PublicationSettings,
): string {
  const pkg: DraftPackage = {
    version: DRAFT_PACKAGE_VERSION,
    savedAt: new Date().toISOString(),
    publication,
    settings,
  }
  return JSON.stringify(pkg, null, 2)
}

export function parseDraftPackageJson(rawJson: string): DraftPackage {
  const parsed: unknown = JSON.parse(rawJson)
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('无效的归源数据包格式。')
  }
  const obj = parsed as Partial<DraftPackage>
  const pubIssues = validatePublicationData(obj.publication)
  if (pubIssues.length > 0) {
    throw new Error(`族谱数据无效：${formatValidationIssues(pubIssues)}`)
  }
  const mergedSettings = normalizeSettings({
    ...DEFAULT_PUBLICATION_SETTINGS,
    ...(obj.settings && typeof obj.settings === 'object' ? obj.settings : {}),
  })
  const settingsIssues = validateSettings(mergedSettings)
  if (settingsIssues.length > 0) {
    throw new Error(`排版设置无效：${formatValidationIssues(settingsIssues)}`)
  }
  return {
    version: DRAFT_PACKAGE_VERSION,
    savedAt: typeof obj.savedAt === 'string' ? obj.savedAt : new Date().toISOString(),
    publication: obj.publication as PublicationData,
    settings: mergedSettings,
  }
}
