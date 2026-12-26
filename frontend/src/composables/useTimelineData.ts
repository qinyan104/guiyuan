import { computed, ref, type ComputedRef } from 'vue'
import { resolveExactDate, resolvePersonYear } from '../lib/dateUtils'
import { getHistoricalEra, type HistoricalDateInfo } from '../lib/dynastyUtils'
import { computeGenerationMap } from '../lib/generationMap'
import { isPersonDeceased } from '../lib/personStatus'
import type { Person, PublicationData } from '../types/family'

export interface TimelineEvent {
  person: Person
  year: number
  exactDate: number
  type: 'birth' | 'death'
  label: string
  centuryStart: number
  era: HistoricalDateInfo
  generation?: number
  ageAtDeath?: number
}

export interface TimelineYearGroup {
  year: number
  eraLabel: string
  events: TimelineEvent[]
}

export interface TimelineCenturyGroup {
  centuryStart: number
  eraName: string
  events: TimelineEvent[]
  yearGroups: TimelineYearGroup[]
  births: number
  deaths: number
  people: number
}

export interface LifespanItem {
  person: Person
  generation?: number
  birthYear: number
  deathYear: number | null
  lifespan: number | null
  isOngoing: boolean
  era: HistoricalDateInfo
}

export interface SpectrumTick {
  year: number
  leftPercent: number
}

function formatCleanEraLabel(year: number, era: HistoricalDateInfo): string {
  if (!era.fullLabel) return ''
  // 现代年份去掉冗余的「公元XXXX年」，保留干支生肖等简洁信息
  if (year >= 1949) {
    const cleaned = era.fullLabel
      .replace(new RegExp(`公元\\s*${year}\\s*年?`, 'g'), '')
      .replace(/^[\s·()（）]+|[\s·()（）]+$/g, '')
    return cleaned
  }
  return era.fullLabel
}

export function useTimelineData(pubData: ComputedRef<PublicationData>) {
  const viewMode = ref<'feed' | 'spectrum'>('feed')
  const filterType = ref<'all' | 'birth' | 'death'>('all')
  const searchQuery = ref('')
  const selectedGeneration = ref<number | null>(null)

  const generationMap = computed(() => computeGenerationMap(pubData.value))

  const totalPeopleCount = computed(() => Object.keys(pubData.value.people ?? {}).length)

  const allEvents = computed<TimelineEvent[]>(() => {
    const events: TimelineEvent[] = []
    const people = Object.values(pubData.value.people ?? {})

    for (const person of people) {
      const birthYear = resolvePersonYear(person.birthYear, person.birth)
      const deathYear = resolvePersonYear(person.deathYear, person.death)
      const generation = generationMap.value.get(person.id)
      const age = birthYear !== null && deathYear !== null && deathYear >= birthYear ? deathYear - birthYear : undefined

      if (birthYear !== null) {
        events.push({
          person,
          year: birthYear,
          exactDate: resolveExactDate(person.birthYear, person.birth),
          type: 'birth',
          label: person.birth || `${birthYear}年`,
          centuryStart: Math.floor(birthYear / 100) * 100,
          era: getHistoricalEra(birthYear),
          generation,
        })
      }
      if (deathYear !== null) {
        events.push({
          person,
          year: deathYear,
          exactDate: resolveExactDate(person.deathYear, person.death),
          type: 'death',
          label: person.death || `${deathYear}年`,
          centuryStart: Math.floor(deathYear / 100) * 100,
          era: getHistoricalEra(deathYear),
          generation,
          ageAtDeath: age,
        })
      }
    }
    return events.sort((a, b) =>
      a.exactDate !== b.exactDate ? a.exactDate - b.exactDate : a.type === 'birth' ? -1 : 1,
    )
  })

  const availableGenerations = computed(() => {
    const generations = new Set<number>()
    for (const event of allEvents.value) {
      if (event.generation !== undefined) generations.add(event.generation)
    }
    return Array.from(generations).sort((a, b) => a - b)
  })

  const filteredEvents = computed(() => {
    const query = searchQuery.value.trim().toLowerCase()
    return allEvents.value.filter(event => {
      if (filterType.value !== 'all' && event.type !== filterType.value) return false
      if (selectedGeneration.value !== null && event.generation !== selectedGeneration.value) return false
      if (query) {
        const matchesName = event.person.name.toLowerCase().includes(query)
        const matchesYear = String(event.year).includes(query)
        const matchesEra = event.era.fullLabel.toLowerCase().includes(query)
        const matchesDetail = event.label.toLowerCase().includes(query)
        if (!matchesName && !matchesYear && !matchesEra && !matchesDetail) return false
      }
      return true
    })
  })

  const centuryGroups = computed<TimelineCenturyGroup[]>(() => {
    const groups = new Map<number, TimelineEvent[]>()
    for (const event of filteredEvents.value) {
      if (!groups.has(event.centuryStart)) groups.set(event.centuryStart, [])
      groups.get(event.centuryStart)?.push(event)
    }
    return Array.from(groups.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([centuryStart, events]) => {
        const byYear = new Map<number, TimelineEvent[]>()
        for (const ev of events) {
          const list = byYear.get(ev.year)
          if (list) list.push(ev)
          else byYear.set(ev.year, [ev])
        }
        const yearGroups: TimelineYearGroup[] = Array.from(byYear.entries())
          .sort((a, b) => a[0] - b[0])
          .map(([year, list]) => ({
            year,
            eraLabel: formatCleanEraLabel(year, list[0].era),
            events: list,
          }))

        return {
          centuryStart,
          eraName: events[0]?.era.dynasty ?? '',
          events,
          yearGroups,
          births: events.filter(event => event.type === 'birth').length,
          deaths: events.filter(event => event.type === 'death').length,
          people: new Set(events.map(event => event.person.id)).size,
        }
      })
  })

  const lifespanItems = computed<LifespanItem[]>(() => {
    const query = searchQuery.value.trim().toLowerCase()
    const items: LifespanItem[] = []
    for (const person of Object.values(pubData.value.people ?? {})) {
      const birthYear = resolvePersonYear(person.birthYear, person.birth)
      if (birthYear === null) continue
      const deathYear = resolvePersonYear(person.deathYear, person.death)
      const generation = generationMap.value.get(person.id)
      const lifespan = deathYear !== null && deathYear >= birthYear ? deathYear - birthYear : null
      const isOngoing = deathYear === null && !isPersonDeceased(person)
      if (selectedGeneration.value !== null && generation !== selectedGeneration.value) continue
      if (query) {
        const matchesName = person.name.toLowerCase().includes(query)
        const matchesYear =
          String(birthYear).includes(query) || (deathYear !== null && String(deathYear).includes(query))
        if (!matchesName && !matchesYear) continue
      }
      items.push({ person, generation, birthYear, deathYear, lifespan, isOngoing, era: getHistoricalEra(birthYear) })
    }
    return items.sort((a, b) => a.birthYear - b.birthYear)
  })

  const minYear = computed(() => (allEvents.value.length ? allEvents.value[0].year : 0))
  const maxYear = computed(() => (allEvents.value.length ? allEvents.value[allEvents.value.length - 1].year : 0))
  const earliest = computed(() => (allEvents.value.length ? allEvents.value[0].year : null))
  const latest = computed(() => (allEvents.value.length ? allEvents.value[allEvents.value.length - 1].year : null))
  const span = computed(() => (earliest.value !== null && latest.value !== null ? latest.value - earliest.value : null))
  const totalEvents = computed(() => allEvents.value.length)
  const distinctPeople = computed(() => new Set(allEvents.value.map(event => event.person.id)).size)
  const coveragePercent = computed(() =>
    totalPeopleCount.value > 0 ? Math.round((distinctPeople.value / totalPeopleCount.value) * 100) : 0,
  )

  const spectrumTicks = computed<SpectrumTick[]>(() => {
    const start = minYear.value
    const end = maxYear.value
    const total = end - start
    if (total <= 0) return []

    const rawStep = total / 4
    const niceSteps = [1, 2, 5, 10, 20, 25, 50, 100, 200, 500]
    const step = niceSteps.find(s => s >= rawStep) ?? Math.ceil(rawStep / 100) * 100
    const firstTick = Math.ceil(start / step) * step

    const ticks: SpectrumTick[] = []
    for (let y = firstTick; y < end; y += step) {
      const leftPercent = ((y - start) / total) * 100
      if (leftPercent >= 4 && leftPercent <= 96) {
        ticks.push({ year: y, leftPercent })
      }
    }
    return ticks
  })

  function centuryLabel(centuryStart: number): string {
    if (centuryStart < 0) return `公元前 ${Math.abs(centuryStart)} 年代`
    const century = Math.floor(centuryStart / 100) + 1
    return `公元 ${century} 世纪 (${centuryStart}年代)`
  }

  function getLifespanBarLeft(birthYear: number): number {
    const total = maxYear.value - minYear.value || 1
    return Math.max(0, Math.min(100, ((birthYear - minYear.value) / total) * 100))
  }

  function getLifespanBarWidth(item: LifespanItem): number {
    const total = maxYear.value - minYear.value || 1
    const currentYear = new Date().getFullYear()
    let end: number
    if (item.deathYear !== null) {
      end = item.deathYear
    } else if (item.isOngoing && item.birthYear >= currentYear - 110) {
      // 现代在世族人截断到当前年份与时间轴最大值之间，避免虚构未来年份
      end = Math.min(Math.max(currentYear, maxYear.value), currentYear)
      end = Math.min(end, maxYear.value)
    } else {
      end = Math.min(item.birthYear + (item.lifespan ?? 60), maxYear.value)
    }
    const left = getLifespanBarLeft(item.birthYear)
    const width = (Math.max(1, end - item.birthYear) / total) * 100
    return Math.max(1.5, Math.min(100 - left, width))
  }

  return {
    viewMode,
    filterType,
    searchQuery,
    selectedGeneration,
    totalPeopleCount,
    coveragePercent,
    allEvents,
    availableGenerations,
    filteredEvents,
    centuryGroups,
    lifespanItems,
    spectrumTicks,
    minYear,
    maxYear,
    earliest,
    latest,
    span,
    totalEvents,
    distinctPeople,
    centuryLabel,
    getLifespanBarLeft,
    getLifespanBarWidth,
  }
}
