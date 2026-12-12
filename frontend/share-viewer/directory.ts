import type { Person } from '../src/types/family'
import type { SetViewMode, ShareData, ViewportInteraction } from './types'
import { closestTarget, escapeHtml } from './dom'
import { showDetail } from './detailDrawer'

export function renderDirectory(data: ShareData): void {
  const container = document.getElementById('directory-content')
  if (!container) return
  const { people, families, focusFamilyId } = data.publication
  const childIds = new Set(Object.values(families).flatMap(family => family.children || []))
  const generations = new Map<string, number>()
  const queue: string[] = []
  const focusFamily = families[focusFamilyId]
  const roots = focusFamily?.adults || Object.keys(people).filter(id => !childIds.has(id))
  for (const id of roots) {
    if (people[id]) {
      generations.set(id, 1)
      queue.push(id)
    }
  }
  for (let index = 0; index < queue.length; index++) {
    const personId = queue[index]
    const generation = generations.get(personId) || 1
    for (const family of Object.values(families)) {
      if (!family.adults?.includes(personId)) continue
      for (const id of family.adults) {
        if (people[id] && !generations.has(id)) {
          generations.set(id, generation)
          queue.push(id)
        }
      }
      for (const id of family.children || []) {
        if (people[id] && !generations.has(id)) {
          generations.set(id, generation + 1)
          queue.push(id)
        }
      }
    }
  }
  const groups = new Map<number, Person[]>()
  const others: Person[] = []
  for (const [id, person] of Object.entries(people)) {
    const generation = generations.get(id)
    if (generation) groups.set(generation, [...(groups.get(generation) || []), person])
    else others.push(person)
  }
  const groupMarkup = [...groups.keys()]
    .sort((a, b) => a - b)
    .map(generation => {
      const members = groups.get(generation) || []
      const buttons = members
        .map(person => {
          const life = [
            person.birth || (person.birthYear ? `${person.birthYear}年` : ''),
            person.death || (person.deathYear ? `${person.deathYear}年` : ''),
          ]
            .filter(Boolean)
            .join(' — ')
          const dates =
            life || person.titleName
              ? `<span class="dir-person-dates">${escapeHtml([person.titleName, life].filter(Boolean).join(' · '))}</span>`
              : ''
          return `<button type="button" class="dir-person-btn" data-pid="${escapeHtml(person.id)}"><span class="dir-person-top"><span>${escapeHtml(person.name)}</span><span class="search-result-meta">${person.deceased ? '已故' : '在世'}</span></span>${dates}</button>`
        })
        .join('')
      return `<div class="dir-gen-group"><div class="dir-gen-title"><span>第 ${generation} 世</span><span>${members.length} 人</span></div><div class="dir-grid">${buttons}</div></div>`
    })
  if (others.length) {
    const buttons = others
      .map(
        person =>
          `<button type="button" class="dir-person-btn" data-pid="${escapeHtml(person.id)}"><span class="dir-person-top"><span>${escapeHtml(person.name)}</span></span></button>`,
      )
      .join('')
    groupMarkup.push(
      `<div class="dir-gen-group"><div class="dir-gen-title"><span>其他成员</span><span>${others.length} 人</span></div><div class="dir-grid">${buttons}</div></div>`,
    )
  }
  container.innerHTML = groupMarkup.join('')
  container.querySelectorAll<HTMLElement>('.dir-person-btn').forEach(button => {
    button.addEventListener('click', () => showDetail(button.dataset.pid || '', data))
  })
}

export function setupViewSwitch(interaction: ViewportInteraction): SetViewMode | null {
  const treeButton = document.getElementById('view-btn-tree')
  const directoryButton = document.getElementById('view-btn-dir')
  const viewport = document.getElementById('tree-viewport')
  const directory = document.getElementById('directory-view')
  if (!treeButton || !directoryButton || !viewport || !directory) return null
  const setMode: SetViewMode = mode => {
    const isDirectory = mode === 'directory'
    viewport.style.display = isDirectory ? 'none' : 'block'
    directory.style.display = isDirectory ? 'block' : 'none'
    treeButton.classList.toggle('active', !isDirectory)
    directoryButton.classList.toggle('active', isDirectory)
    if (!isDirectory) interaction.fitToView()
  }
  treeButton.addEventListener('click', () => setMode('tree'))
  directoryButton.addEventListener('click', () => setMode('directory'))
  return setMode
}

export function setupSearch(data: ShareData, interaction: ViewportInteraction, setMode: SetViewMode | null): void {
  const input = document.querySelector<HTMLInputElement>('#share-search-input')
  const results = document.getElementById('share-search-results')
  if (!input || !results) return
  const people = Object.values(data.publication.people)
  input.addEventListener('input', () => {
    const query = input.value.trim().toLowerCase()
    if (!query) {
      results.classList.remove('open')
      results.innerHTML = ''
      return
    }
    const matches = people
      .filter(person =>
        [person.name, person.titleName, person.clan].some(value => value?.toLowerCase().includes(query)),
      )
      .slice(0, 12)
    results.innerHTML = matches.length
      ? matches
          .map(
            person =>
              `<button type="button" class="search-result-item" data-pid="${escapeHtml(person.id)}"><span>${escapeHtml(person.name)}</span><span class="search-result-meta">${escapeHtml([person.titleName, person.birth].filter(Boolean).join(' · '))}</span></button>`,
          )
          .join('')
      : '<div class="search-result-item"><span class="search-result-meta">未找到匹配人物</span></div>'
    results.classList.add('open')
    results.querySelectorAll<HTMLElement>('.search-result-item[data-pid]').forEach(button => {
      button.addEventListener('click', () => {
        const personId = button.dataset.pid || ''
        results.classList.remove('open')
        setMode?.('tree')
        interaction.focusPersonCard(personId)
        showDetail(personId, data)
      })
    })
  })
  document.addEventListener('click', event => {
    if (!closestTarget(event, '#share-search-wrap')) results.classList.remove('open')
  })
}
