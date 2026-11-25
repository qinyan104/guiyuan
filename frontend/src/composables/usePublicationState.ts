import { computed, markRaw, reactive, ref, shallowReactive, shallowRef } from 'vue'

import type { FamilyBranchMode, Gender, Person, PublicationData, PublicationSettings } from '../types/family'
import { findFamilyEntryPersonId, resolveFamilyBranchMode } from '../lib/familyBranchMode'
import { layoutPublication, PAPER_PRESETS } from '../lib/layout'
import { resolveKinshipTermExtended, getKinshipLabelExtended } from '../lib/kinship'
import { suggestLineageNote } from '../lib/lineageLabels'
import { getPersonStatusLabel, isPersonDeceased } from '../lib/personStatus'
import { useDevAudit } from './useDevAudit'

const KINSHIP_NOTES_MAX_PEOPLE = 300

function joinMetaParts(parts: Array<string | undefined>): string {
  return parts.filter((value): value is string => Boolean(value?.trim())).join(' · ')
}

export function usePublicationState(
  initialPublication: PublicationData,
  initialSettings: PublicationSettings,
  viewerPersonId?: string | null,
) {
  const _viewerPersonId = ref<string | null>(viewerPersonId ?? null)
  const audit = useDevAudit('usePublicationState')

  function freezePublication(pub: PublicationData): void {
    if (pub.people) {
      for (const id of Object.keys(pub.people)) {
        pub.people[id] = markRaw(pub.people[id] as object) as (typeof pub.people)[string]
      }
    }
    if (pub.families) {
      for (const id of Object.keys(pub.families)) {
        pub.families[id] = markRaw(pub.families[id] as object) as (typeof pub.families)[string]
      }
    }
  }

  function preparePublicationState(pub: PublicationData): PublicationData {
    freezePublication(pub)
    return {
      ...pub,
      people: shallowReactive(pub.people),
      families: shallowReactive(pub.families),
    }
  }

  const cloned = structuredClone(initialPublication)
  const publication = reactive<PublicationData>(preparePublicationState(cloned))
  const settings = reactive<PublicationSettings>(structuredClone(initialSettings))
  const selectedPersonId = ref(
    publication.families[publication.focusFamilyId]?.adults[0] ?? Object.keys(publication.people)[0] ?? '',
  )
  const hoveredPersonId = ref<string | null>(null)

  const layoutOverride = shallowRef<ReturnType<typeof layoutPublication> | null>(null)
  const layoutPending = ref(false)

  function replaceReactiveObject<T extends object>(target: T, source: T) {
    const timer = audit.trackTimed('replaceReactiveObject', { keys: Object.keys(source).length })
    Object.keys(target).forEach(key => {
      delete (target as Record<string, unknown>)[key]
    })
    const nextSource =
      'people' in source || 'families' in source
        ? preparePublicationState(source as unknown as PublicationData)
        : source
    Object.assign(target, nextSource)
    layoutOverride.value = null
    timer.end({ targetKeys: Object.keys(target).length })
  }

  // O(1) person→family indexes (built once, reused by all computeds)
  const adultToFamily = computed(() => {
    const map = new Map<string, string>()
    for (const family of Object.values(publication.families)) {
      for (const adultId of family.adults) {
        map.set(adultId, family.id)
      }
    }
    return map
  })

  const childToFamily = computed(() => {
    const map = new Map<string, string>()
    for (const family of Object.values(publication.families)) {
      for (const childId of family.children) {
        map.set(childId, family.id)
      }
    }
    return map
  })

  function isPersonId(value: string | undefined): value is string {
    return typeof value === 'string' && value.length > 0
  }

  function findAdultFamilyIdForPerson(personId: string): string | undefined {
    return adultToFamily.value.get(personId)
  }

  function findParentFamilyIdForPerson(personId: string): string | undefined {
    return childToFamily.value.get(personId)
  }

  function getPersonStatus(person: Person | null): string {
    if (!person) return '未选择'
    return getPersonStatusLabel(person)
  }

  function getGenderLabel(gender: Gender): string {
    if (gender === 'male') return '男'
    if (gender === 'female') return '女'
    return '未定'
  }

  function setHoveredPerson(personId: string | null) {
    hoveredPersonId.value = personId
  }

  function getDefaultSelectedPersonId(sourcePublication: PublicationData): string {
    return (
      sourcePublication.families[sourcePublication.focusFamilyId]?.adults[0] ??
      Object.keys(sourcePublication.people)[0] ??
      ''
    )
  }

  // Core computeds
  const peopleList = computed(() => Object.values(publication.people))
  const totalPeople = computed(() => peopleList.value.length)
  const selectedPerson = computed(() => publication.people[selectedPersonId.value] ?? null)
  const layout = computed(() => {
    if (layoutPending.value) {
      const paper = PAPER_PRESETS[settings.paper]
      return {
        width: 1,
        height: 1,
        cards: [],
        lines: [],
        displayedPeople: 0,
        generationCount: 0,
        pageCount: 1,
        paperPixelWidth: paper.width,
        paperPixelHeight: paper.height,
        titleAreaHeight: 0,
      }
    }
    return layoutOverride.value ?? layoutPublication(publication, settings)
  })
  const relationshipToSelected = computed(() => {
    const selected = selectedPersonId.value
    const hovered = hoveredPersonId.value
    if (!selected || !hovered || selected === hovered) return null
    return resolveKinshipTermExtended(publication, selected, hovered)
  })
  const aliveCount = computed(() => peopleList.value.filter(person => !isPersonDeceased(person)).length)
  const deceasedCount = computed(() => totalPeople.value - aliveCount.value)

  // Family computeds
  const selectedAdultFamily = computed(() => {
    const person = selectedPerson.value
    if (!person) return null
    const familyId = findAdultFamilyIdForPerson(person.id)
    return familyId ? publication.families[familyId] : null
  })

  const selectedParentFamily = computed(() => {
    const person = selectedPerson.value
    if (!person) return null
    const familyId = findParentFamilyIdForPerson(person.id)
    return familyId ? publication.families[familyId] : null
  })

  const selectedSpouse = computed(() => {
    const person = selectedPerson.value
    const family = selectedAdultFamily.value
    if (!person || !family) return null
    const spouseId = family.adults.find(adultId => adultId && adultId !== person.id)
    return spouseId ? (publication.people[spouseId] ?? null) : null
  })

  const selectedChildren = computed(() => {
    const family = selectedAdultFamily.value
    if (!family) return []
    return family.children
      .map(childId => publication.people[childId])
      .filter((person): person is Person => Boolean(person))
  })

  const selectedParents = computed(() => {
    const family = selectedParentFamily.value
    if (!family) return []
    return family.adults
      .map(adultId => (adultId ? publication.people[adultId] : null))
      .filter((person): person is Person => Boolean(person))
  })

  // Branch computeds
  const selectedBranchEntryPerson = computed(() => {
    const family = selectedAdultFamily.value
    if (!family) return null
    const entryPersonId = findFamilyEntryPersonId(publication, family.id)
    return entryPersonId ? (publication.people[entryPersonId] ?? null) : null
  })

  const selectedBranchMode = computed<FamilyBranchMode | ''>(() => {
    const family = selectedAdultFamily.value
    if (!family) return ''
    return resolveFamilyBranchMode(publication, family.id) ?? ''
  })

  const canSetSelectedBranchMode = computed(() =>
    Boolean(selectedBranchEntryPerson.value?.gender === 'female' && selectedAdultFamily.value),
  )

  const selectedOutMarriedDaughter = computed(() => {
    const person = selectedPerson.value
    const family = selectedAdultFamily.value
    if (person?.gender !== 'female' || !family) return null
    const hasParentFamily = Boolean(findParentFamilyIdForPerson(person.id))
    const hasSpouse = family.adults.filter(isPersonId).length > 1
    return hasParentFamily && hasSpouse && selectedBranchMode.value === 'married-out' ? person : null
  })

  const selectedInLawOfOutMarriedDaughter = computed(() => {
    const spouse = selectedSpouse.value
    if (spouse?.gender !== 'female') return null
    return findParentFamilyIdForPerson(spouse.id) && selectedBranchMode.value === 'married-out' ? spouse : null
  })

  const canAddSpouse = computed(() => {
    const family = selectedAdultFamily.value
    if (!family) return true
    return family.adults.filter(isPersonId).length < 2
  })

  const parentActionLabel = computed(() => {
    const parentCount = selectedParents.value.length
    if (parentCount === 0) return '新增父母'
    if (parentCount === 1) return '补全父母'
    return '已有完整父母'
  })

  const hasCompleteParents = computed(() => selectedParents.value.length >= 2)

  const selectedChildItems = computed(() =>
    selectedChildren.value.map((person, index, list) => ({
      person,
      index,
      isFirst: index === 0,
      isLast: index === list.length - 1,
      relationType: selectedAdultFamily.value?.childRelations?.[person.id],
    })),
  )

  const selectedExtraSpouses = computed(() => {
    const person = selectedPerson.value
    const primaryFamilyId = selectedAdultFamily.value?.id
    if (!person) return []
    return Object.values(publication.families)
      .filter(family => family.id !== primaryFamilyId && family.adults.includes(person.id))
      .flatMap(family =>
        family.adults
          .filter(adultId => adultId && adultId !== person.id)
          .map(adultId => publication.people[adultId])
          .filter((spouse): spouse is Person => Boolean(spouse)),
      )
  })

  const selectedParentFamilies = computed(() => {
    const person = selectedPerson.value
    if (!person) return []
    const families = Object.values(publication.families).filter(family => family.children.includes(person.id))
    const primaryId =
      person.primaryParentFamilyId && families.some(f => f.id === person.primaryParentFamilyId)
        ? person.primaryParentFamilyId
        : (families.find(f => !f.childRelations?.[person.id] || f.childRelations[person.id] === 'biological')?.id ??
          families[0]?.id)
    return families.map(family => ({
      familyId: family.id,
      parents: family.adults.map(id => publication.people[id]).filter((p): p is Person => Boolean(p)),
      relationType: family.childRelations?.[person.id] ?? ('biological' as const),
      isPrimary: family.id === primaryId,
    }))
  })

  const selectedPersonLineageSuggestion = computed(() => {
    const person = selectedPerson.value
    if (!person) return ''
    return suggestLineageNote(publication, person.id)
  })

  const selectedPersonMeta = computed(() => {
    const person = selectedPerson.value
    if (!person) return '未选择人物'
    const identityMeta =
      joinMetaParts([
        person.titleName,
        person.clan,
        person.note || selectedPersonLineageSuggestion.value || getGenderLabel(person.gender),
      ]) || getGenderLabel(person.gender)
    const parts = [
      identityMeta,
      selectedSpouse.value ? `配偶 ${selectedSpouse.value.name}` : '未建配偶',
      `${selectedChildren.value.length} 位子女`,
    ]
    return parts.join(' · ')
  })

  const canSwapAdults = computed(() => {
    const family = selectedAdultFamily.value
    return Boolean(family && family.adults.filter(isPersonId).length > 1)
  })

  // Root / branch
  const rootFamilyId = computed(() => Object.keys(publication.families)[0] ?? '')
  const isRootFamilyFocused = computed(() =>
    Boolean(rootFamilyId.value && publication.focusFamilyId === rootFamilyId.value),
  )

  const isSelectedBranchFocused = computed(() => {
    const person = selectedPerson.value
    if (!person) return false
    const familyId = findAdultFamilyIdForPerson(person.id)
    return Boolean(familyId && familyId === publication.focusFamilyId)
  })

  const branchActionLabel = computed(() => (isSelectedBranchFocused.value ? '已是当前宗支' : '设为当前宗支'))

  const kinshipNotes = computed(() => {
    if (!_viewerPersonId.value) return null as Record<string, string> | null
    const personIds = Object.keys(publication.people)
    // ponytail: full-card kinship labels are O(n * kinship); show them only while the graph is small.
    if (personIds.length > KINSHIP_NOTES_MAX_PEOPLE) return null
    const map: Record<string, string> = {}
    for (const pid of personIds) {
      if (pid === _viewerPersonId.value) {
        map[pid] = '本人'
      } else {
        const label = getKinshipLabelExtended(publication, _viewerPersonId.value, pid)
        if (label && label !== '未知关系') {
          map[pid] = label
        }
      }
    }
    return map
  })

  function getKinshipNote(personId: string): string | null {
    const viewerId = _viewerPersonId.value
    if (!viewerId || !personId) return null
    if (personId === viewerId) return '本人'
    const label = getKinshipLabelExtended(publication, viewerId, personId)
    return label && label !== '未知关系' ? label : null
  }

  // Focus family
  const focusFamily = computed(
    () => publication.families[publication.focusFamilyId] ?? Object.values(publication.families)[0],
  )

  const focusFamilyLabel = computed(() => {
    const adults = focusFamily.value?.adults.filter(isPersonId) ?? []
    return adults.map(adultId => publication.people[adultId]?.name ?? adultId).join(' · ') || '未设置宗支'
  })

  const focusLineageCrumbs = computed(() => {
    const family = focusFamily.value
    if (!family) return ['未设置宗支']
    const branchMode = resolveFamilyBranchMode(publication, family.id)
    const rootFamId = Object.keys(publication.families)[0]
    const scopeLabel =
      branchMode === 'married-out'
        ? '外嫁支系'
        : branchMode === 'uxorilocal'
          ? '招婿承支'
          : family.id === rootFamId
            ? '父系主谱'
            : '父系分支'
    return [scopeLabel, focusFamilyLabel.value]
  })

  function setViewerPersonId(id: string | null) {
    audit.track('setViewerPersonId', { from: _viewerPersonId.value, to: id })
    _viewerPersonId.value = id
  }

  function beginLayoutCalculation() {
    layoutPending.value = true
    layoutOverride.value = null
  }

  function applyCalculatedLayout(nextLayout: ReturnType<typeof layoutPublication>) {
    layoutOverride.value = markRaw(nextLayout)
    layoutPending.value = false
  }

  function invalidateLayout() {
    layoutOverride.value = null
  }

  return {
    // State
    publication,
    settings,
    selectedPersonId,
    hoveredPersonId,
    // Helpers
    replaceReactiveObject,
    isPersonId,
    findAdultFamilyIdForPerson,
    findParentFamilyIdForPerson,
    getPersonStatus,
    getGenderLabel,
    getDefaultSelectedPersonId,
    setHoveredPerson,
    // Core computeds
    peopleList,
    totalPeople,
    selectedPerson,
    layout,
    beginLayoutCalculation,
    applyCalculatedLayout,
    invalidateLayout,
    relationshipToSelected,
    aliveCount,
    deceasedCount,
    // Family computeds
    selectedAdultFamily,
    selectedParentFamily,
    selectedSpouse,
    selectedChildren,
    selectedParents,
    // Branch computeds
    selectedBranchEntryPerson,
    selectedBranchMode,
    canSetSelectedBranchMode,
    selectedOutMarriedDaughter,
    selectedInLawOfOutMarriedDaughter,
    canAddSpouse,
    parentActionLabel,
    hasCompleteParents,
    selectedChildItems,
    selectedExtraSpouses,
    selectedParentFamilies,
    selectedPersonLineageSuggestion,
    kinshipNotes,
    getKinshipNote,
    setViewerPersonId,
    viewerPersonId: _viewerPersonId,
    selectedPersonMeta,
    canSwapAdults,
    // Root/branch
    rootFamilyId,
    isRootFamilyFocused,
    isSelectedBranchFocused,
    branchActionLabel,
    // Focus family
    focusFamily,
    focusFamilyLabel,
    focusLineageCrumbs,
  }
}

export type PublicationState = ReturnType<typeof usePublicationState>

export type PublicationStateReturn = ReturnType<typeof usePublicationState>
