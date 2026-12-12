import type { CalendarType, FamilyUnit, Person } from '../src/types/family'
import type { ShareData } from './types'
import { closestTarget, escapeHtml, getElement } from './dom'

function getRelationships(personId: string, families: Record<string, FamilyUnit>) {
  const parents: string[] = []
  const spouses: string[] = []
  const children: string[] = []
  for (const family of Object.values(families)) {
    if (family.children?.includes(personId)) parents.push(...(family.adults || []))
    if (family.adults?.includes(personId)) {
      spouses.push(...family.adults.filter(id => id !== personId))
      children.push(...(family.children || []))
    }
  }
  return { parents, spouses, children }
}

function personChip(person: Person, id: string): string {
  const genderClass = person.gender === 'male' ? 'gm' : person.gender === 'female' ? 'gf' : ''
  return `<button class="rel-item ${genderClass}" data-pid="${escapeHtml(id)}"><span class="rel-avatar">${escapeHtml(person.name?.charAt(0) || '?')}</span><span class="rel-name">${escapeHtml(person.name)}</span></button>`
}

function formatDateWithCalendar(text?: string, year?: number, calendar?: CalendarType): string {
  if (!text) return year ? `${year}年` : ''
  let suffix = ''
  if (calendar === 'lunar' && !text.includes('农历') && !text.includes('阴历')) suffix = ' (农历)'
  else if (calendar === 'solar') suffix = ' (公历)'
  if (year && !/\d{3,4}/.test(text)) return `${text} (约公历 ${year} 年)${suffix}`
  return text + suffix
}

interface DetailField {
  label: string
  value: string
}

function detailGroup(title: string, fields: DetailField[]): string {
  if (!fields.length) return ''
  return `<div class="detail-group"><div class="detail-group-title">${title}</div><div class="detail-fields">${fields.map(field => `<div class="detail-field"><span class="detail-label">${escapeHtml(field.label)}</span><span class="detail-value">${escapeHtml(field.value)}</span></div>`).join('')}</div></div>`
}

export function showDetail(personId: string, data: ShareData): void {
  const person = data.publication.people[personId]
  if (!person) return
  const relationships = getRelationships(personId, data.publication.families)
  const avatar = person.avatarUrl?.startsWith('data:')
    ? `<img class="detail-avatar" src="${escapeHtml(person.avatarUrl)}" alt="${escapeHtml(person.name)}">`
    : `<div class="detail-avatar detail-avatar--empty">${escapeHtml(person.name?.charAt(0) || '?')}</div>`
  const lifeFields: DetailField[] = []
  if (person.birth || person.birthYear) {
    lifeFields.push({
      label: '生年',
      value: formatDateWithCalendar(person.birth, person.birthYear, person.birthCalendar),
    })
  }
  if (person.death || person.deathYear) {
    lifeFields.push({
      label: '卒年',
      value: formatDateWithCalendar(person.death, person.deathYear, person.deathCalendar),
    })
  }
  if (person.age) lifeFields.push({ label: person.death ? '享年' : '年龄', value: person.age })
  const extraFields: DetailField[] = []
  if (person.clan) extraFields.push({ label: '世系', value: person.clan })
  if (person.titleName) extraFields.push({ label: '称号', value: person.titleName })
  if (person.note) extraFields.push({ label: '注记', value: person.note })
  const relationGroups = (['parents', 'spouses', 'children'] as const)
    .filter(key => relationships[key].length)
    .map(key => {
      const label = { parents: '父母', spouses: '配偶', children: '子女' }[key]
      const chips = relationships[key]
        .map(id => (data.publication.people[id] ? personChip(data.publication.people[id], id) : ''))
        .join('')
      return `<div class="rel-group"><span class="rel-label">${label}</span><div class="rel-body">${chips}</div></div>`
    })
    .join('')
  const relations = relationGroups
    ? `<div class="detail-group"><div class="detail-group-title">亲属关系</div><div class="detail-relations">${relationGroups}</div></div>`
    : ''
  const content = getElement('detail-content')
  content.innerHTML = `<div class="detail-body"><div class="detail-left"><div class="detail-profile">${avatar}<div class="detail-name">${escapeHtml(person.name)}</div><div class="detail-tags"><span>${person.gender === 'male' ? '男' : person.gender === 'female' ? '女' : '未知'}</span><span class="${person.deceased ? 'deceased' : 'alive'}">${person.deceased ? '已故' : '在世'}</span></div></div></div><div class="detail-right">${detailGroup('生卒信息', lifeFields)}${detailGroup('补充信息', extraFields)}${relations}</div></div>`
  getElement('detail-panel').classList.add('visible')
  content.querySelectorAll<HTMLElement>('.rel-item').forEach(item => {
    item.addEventListener('click', () => showDetail(item.dataset.pid || '', data))
  })
}

function hideDetail(): void {
  getElement('detail-panel').classList.remove('visible')
}

export function setupCardClick(viewport: HTMLElement, data: ShareData): void {
  viewport.addEventListener('click', event => {
    const personId = closestTarget(event, '.person-card')?.getAttribute('data-person-id')
    if (personId) showDetail(personId, data)
  })
}

export function setupClosePanel(): void {
  const panel = getElement('detail-panel')
  getElement('detail-close').addEventListener('click', hideDetail)
  panel.addEventListener('click', event => {
    if (event.target === panel) hideDetail()
  })
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') hideDetail()
  })
}
