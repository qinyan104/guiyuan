import { computed, type ComputedRef } from 'vue'
import { resolvePersonYear } from '../lib/dateUtils'
import { computeGenerationMap } from '../lib/generationMap'
import { isPersonDeceased } from '../lib/personStatus'
import type { Person, PublicationData } from '../types/family'

export interface CompletenessItem {
  key: string
  label: string
  filled: number
  total: number
  percent: number
}

const HONORIFIC_STOP_CHARS = new Set([
  '氏',
  '公',
  '母',
  '主',
  '妃',
  '后',
  '王',
  '君',
  '娘',
  '姐',
  '妹',
  '哥',
  '弟',
])

export function usePublicationStats(pubData: ComputedRef<PublicationData>) {
  const people = computed<Person[]>(() => Object.values(pubData.value.people ?? {}))
  const totalCount = computed(() => people.value.length)

  // ── 性别与在世统计（统一使用 isPersonDeceased 口径） ──
  const maleCount = computed(() => people.value.filter(p => p.gender === 'male').length)
  const femaleCount = computed(() => people.value.filter(p => p.gender === 'female').length)
  const deceasedCount = computed(() => people.value.filter(p => isPersonDeceased(p)).length)
  const aliveCount = computed(() => totalCount.value - deceasedCount.value)
  const malePercent = computed(() => (totalCount.value ? Math.round((maleCount.value / totalCount.value) * 100) : 0))

  // ── 堂号与修谱信息 ──
  const clanHallInfo = computed(() => {
    const info = pubData.value.info
    if (!info) return null
    return {
      hall: info.hallName?.trim(),
      motto: info.familyMotto?.trim(),
      origin: info.ancestralOrigin?.trim(),
    }
  })

  // ── 准确世代计算（复用统一 computeGenerationMap，不受 focusFamilyId 偏移影响） ──
  const generationMap = computed(() => computeGenerationMap(pubData.value))

  const generationDistribution = computed(() => {
    const counts = new Map<number, number>()
    for (const p of people.value) {
      const g = generationMap.value.get(p.id) ?? 0
      counts.set(g, (counts.get(g) ?? 0) + 1)
    }
    return Array.from(counts.entries()).sort((a, b) => a[0] - b[0])
  })

  const maxGenCount = computed(() => {
    let m = 1
    for (const [, c] of generationDistribution.value) {
      if (c > m) m = c
    }
    return m
  })

  const generationCount = computed(() => {
    const gens = generationDistribution.value.map(([g]) => g).filter(g => g > 0)
    return gens.length ? Math.max(...gens) : 0
  })

  const peakGeneration = computed(() => {
    let maxGen = 0
    let maxC = 0
    for (const [g, c] of generationDistribution.value) {
      if (g > 0 && c > maxC) {
        maxC = c
        maxGen = g
      }
    }
    return maxGen > 0 ? [maxGen, maxC] : null
  })

  const generationDetails = computed(() => {
    return generationDistribution.value.map(([g, c]) => {
      const pInGen = people.value.filter(p => (generationMap.value.get(p.id) ?? 0) === g)
      const m = pInGen.filter(p => p.gender === 'male').length
      const f = pInGen.filter(p => p.gender === 'female').length
      const unknown = Math.max(0, c - m - f)
      return {
        generation: g,
        count: c,
        male: m,
        female: f,
        unknown,
        maleRatio: c > 0 ? (m / c) * 100 : 0,
        femaleRatio: c > 0 ? (f / c) * 100 : 0,
      }
    })
  })

  // ── 编修完整度体检 ──
  const completenessItems = computed<CompletenessItem[]>(() => {
    const total = totalCount.value
    if (total === 0) return []

    const linkedIds = new Set<string>()
    for (const fam of Object.values(pubData.value.families ?? {})) {
      if (fam.adults.length >= 2 || fam.children.length > 0) {
        for (const id of fam.adults) linkedIds.add(id)
        for (const id of fam.children) linkedIds.add(id)
      }
    }

    const withBirth = people.value.filter(p => resolvePersonYear(p.birthYear, p.birth) !== null).length
    const withRelations = people.value.filter(p => linkedIds.has(p.id)).length
    const withTitleOrClan = people.value.filter(p => Boolean(p.titleName?.trim() || p.clan?.trim())).length
    const withNote = people.value.filter(p => Boolean(p.note?.trim())).length

    const toItem = (key: string, label: string, filled: number): CompletenessItem => ({
      key,
      label,
      filled,
      total,
      percent: Math.round((filled / total) * 100),
    })

    return [
      toItem('birth', '生年记录', withBirth),
      toItem('relations', '血缘 / 姻亲关联', withRelations),
      toItem('title', '字号 / 房支', withTitleOrClan),
      toItem('note', '生平备注', withNote),
    ]
  })

  const completenessScore = computed(() => {
    if (completenessItems.value.length === 0) return 0
    const sum = completenessItems.value.reduce((acc, item) => acc + item.percent, 0)
    return Math.round(sum / completenessItems.value.length)
  })

  // ── 寿数与历史年代统计 ──
  const lifespans = computed<number[]>(() => {
    const list: number[] = []
    for (const p of people.value) {
      const by = resolvePersonYear(p.birthYear, p.birth)
      const dy = resolvePersonYear(p.deathYear, p.death)
      if (by !== null && dy !== null && dy >= by) {
        const age = dy - by
        if (age >= 0 && age <= 120) list.push(age)
      }
    }
    return list
  })

  const avgLifespan = computed(() => {
    if (lifespans.value.length === 0) return null
    const sum = lifespans.value.reduce((acc, v) => acc + v, 0)
    return Math.round(sum / lifespans.value.length)
  })

  const oldestPerson = computed(() => {
    let maxAge = -1
    let target: { person: Person; years: number; birth: string; death: string } | null = null
    for (const p of people.value) {
      const by = resolvePersonYear(p.birthYear, p.birth)
      const dy = resolvePersonYear(p.deathYear, p.death)
      if (by !== null && dy !== null && dy >= by) {
        const age = dy - by
        if (age > maxAge) {
          maxAge = age
          target = { person: p, years: age, birth: p.birth || `${by}年`, death: p.death || `${dy}年` }
        }
      }
    }
    return target
      ? {
          id: target.person.id,
          name: target.person.name,
          years: target.years,
          birth: target.birth,
          death: target.death,
        }
      : null
  })

  const lifespanBuckets = computed(() => {
    const buckets = [
      { label: '30岁以下', min: 0, max: 29, count: 0 },
      { label: '30-49岁', min: 30, max: 49, count: 0 },
      { label: '50-69岁', min: 50, max: 69, count: 0 },
      { label: '70-79岁 (古稀)', min: 70, max: 79, count: 0 },
      { label: '80岁以上 (耄耋)', min: 80, max: 150, count: 0 },
    ]
    for (const age of lifespans.value) {
      for (const b of buckets) {
        if (age >= b.min && age <= b.max) {
          b.count++
          break
        }
      }
    }
    return buckets.map(b => [b.label, b.count] as [string, number])
  })

  const maxBucket = computed(() => {
    let m = 1
    for (const [, c] of lifespanBuckets.value) {
      if (c > m) m = c
    }
    return m
  })

  // ── 历代跨度 ──
  const timelineSpan = computed(() => {
    let earliest = Infinity
    let latest = -Infinity
    for (const p of people.value) {
      const by = resolvePersonYear(p.birthYear, p.birth)
      const dy = resolvePersonYear(p.deathYear, p.death)
      if (by !== null) {
        if (by < earliest) earliest = by
        if (by > latest) latest = by
      }
      if (dy !== null) {
        if (dy < earliest) earliest = dy
        if (dy > latest) latest = dy
      }
    }
    if (earliest === Infinity || latest === -Infinity) return null
    return latest - earliest
  })

  // ── 昭穆字派高频字（过滤称谓停用字，并建立按字查人索引） ──
  const nameCharPeopleMap = computed(() => {
    const map = new Map<string, Person[]>()
    for (const p of people.value) {
      const raw = (p.name || '').trim()
      if (raw.length < 2) continue
      const givenName = raw.slice(1)
      const seenInName = new Set<string>()
      for (const ch of givenName) {
        if (!/^[\u4e00-\u9fa5]$/.test(ch) || HONORIFIC_STOP_CHARS.has(ch) || seenInName.has(ch)) continue
        seenInName.add(ch)
        const list = map.get(ch)
        if (list) list.push(p)
        else map.set(ch, [p])
      }
    }
    return map
  })

  const nameCharDist = computed(() => {
    return Array.from(nameCharPeopleMap.value.entries())
      .map(([ch, list]) => [ch, list.length] as [string, number])
      .sort((a, b) => b[1] - a[1])
      .filter(([, c]) => c >= 2)
      .slice(0, 12)
  })

  // ── 姓氏与主要姻亲（建立按姓查人索引） ──
  const surnamePeopleMap = computed(() => {
    const map = new Map<string, Person[]>()
    for (const p of people.value) {
      const n = (p.name || '').trim()
      if (n.length >= 1) {
        const s = n.charAt(0)
        const list = map.get(s)
        if (list) list.push(p)
        else map.set(s, [p])
      }
    }
    return map
  })

  const surnameDist = computed(() => {
    return Array.from(surnamePeopleMap.value.entries())
      .map(([s, list]) => [s, list.length] as [string, number])
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
  })

  const maxSurname = computed(() => {
    let m = 1
    for (const [, c] of surnameDist.value) {
      if (c > m) m = c
    }
    return m
  })

  // ── 叙述性摘要 ──
  const narrativeSummary = computed(() => {
    if (totalCount.value === 0) return ''
    const parts: string[] = []
    parts.push(`本谱共载族人先祖 ${totalCount.value} 位`)
    if (generationCount.value > 0) parts.push(`历传 ${generationCount.value} 世`)
    if (timelineSpan.value !== null) parts.push(`跨越 ${timelineSpan.value} 年时空脉络`)
    if (peakGeneration.value) parts.push(`于第 ${peakGeneration.value[0]} 世迎繁衍鼎盛 (${peakGeneration.value[1]}人)`)
    if (avgLifespan.value !== null) parts.push(`有据族人平均享寿 ${avgLifespan.value} 岁`)
    return `${parts.join('，')}。`
  })

  return {
    totalCount,
    maleCount,
    femaleCount,
    deceasedCount,
    aliveCount,
    malePercent,
    clanHallInfo,
    generationMap,
    generationDistribution,
    maxGenCount,
    generationCount,
    peakGeneration,
    generationDetails,
    completenessItems,
    completenessScore,
    lifespans,
    avgLifespan,
    oldestPerson,
    lifespanBuckets,
    maxBucket,
    timelineSpan,
    nameCharDist,
    nameCharPeopleMap,
    surnameDist,
    surnamePeopleMap,
    maxSurname,
    narrativeSummary,
  }
}
