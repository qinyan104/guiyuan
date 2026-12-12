import type { ShareData } from './types'
import { escapeHtml } from './dom'

export function renderPublicationMetadata(data: ShareData): void {
  const publication = data.publication
  const info = publication.info || {}
  const parts: string[] = []
  if (publication.title) parts.push(`<h1>${escapeHtml(publication.title)}</h1>`)
  if (publication.subtitle) parts.push(`<h2>${escapeHtml(publication.subtitle)}</h2>`)
  const infoItems: string[] = []
  if (info.description) infoItems.push(`<p class="info-desc">${escapeHtml(info.description)}</p>`)
  if (info.ancestralOrigin)
    infoItems.push(`<span class="info-tag">郡望/祖籍：${escapeHtml(info.ancestralOrigin)}</span>`)
  if (info.hallName) infoItems.push(`<span class="info-tag">堂号：${escapeHtml(info.hallName)}</span>`)
  if (info.familyMotto) infoItems.push(`<span class="info-tag">族训：${escapeHtml(info.familyMotto)}</span>`)
  if (infoItems.length) parts.push(`<div class="pub-info">${infoItems.join('')}</div>`)
  const header = document.getElementById('pub-header-content')
  if (header) header.innerHTML = parts.join('')
  const people = Object.values(publication.people)
  const deceased = people.filter(person => Boolean(person.deceased || person.death)).length
  const stats = [`共 ${people.length} 人`]
  if (people.length - deceased > 0) stats.push(`在世 ${people.length - deceased} 人`)
  if (deceased > 0) stats.push(`已故 ${deceased} 人`)
  const statsElement = document.getElementById('pub-stats')
  if (statsElement) statsElement.textContent = stats.join(' · ')
  document.title = `${publication.title || '未命名'} - 族谱分享`
}

export function setupHeaderToggle(): void {
  const button = document.getElementById('header-toggle')
  const header = document.getElementById('pub-header')
  if (!button || !header) return
  button.addEventListener('click', () => {
    header.classList.toggle('collapsed')
    button.textContent = header.classList.contains('collapsed') ? '展开' : '收起'
  })
}
