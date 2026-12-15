<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { ArrowLeftRight, ArrowRight, Clock, GitFork, Search, Users, X } from 'lucide-vue-next'
import BaseEmptyState from './BaseEmptyState.vue'
import BaseTag from './BaseTag.vue'
import type { PublicationData, Person } from '../types/family'
import { resolvePersonYear } from '../lib/dateUtils'
import { findRelationshipPathExtended, resolveKinshipTermExtended } from '../lib/kinship'
import type { KinshipPath } from '../lib/kinship'

const props = defineProps<{
  publication: PublicationData
  egoPersonId?: string
}>()

const emit = defineEmits<{
  close: []
}>()

function getInitialCallerId() {
  const id = props.egoPersonId
  return id && props.publication.people[id] ? id : ''
}

const selectedA = ref(getInitialCallerId())
const selectedB = ref('')
const searchA = ref('')
const searchB = ref('')
const showDropdownA = ref(false)
const showDropdownB = ref(false)

watch(
  () => props.egoPersonId,
  () => {
    if (!selectedA.value) selectedA.value = getInitialCallerId()
  },
)

const people = computed(() => {
  return Object.entries(props.publication.people).map(([id, person]) => ({
    id,
    name: person.name,
    gender: person.gender,
    birth: person.birth,
    death: person.death,
    age: person.age,
    clan: person.clan,
  }))
})

function filterPeople(search: string) {
  if (!search.trim()) return people.value
  const q = search.trim().toLowerCase()
  return people.value.filter(p => p.name.toLowerCase().includes(q))
}

const filteredA = computed(() => filterPeople(searchA.value))
const filteredB = computed(() => filterPeople(searchB.value))

function personById(id: string): Person | undefined {
  return props.publication.people[id]
}

const selectedAPerson = computed(() => personById(selectedA.value))
const selectedBPerson = computed(() => personById(selectedB.value))

const result = computed(() => {
  if (!selectedA.value || !selectedB.value) return null
  if (selectedA.value === selectedB.value) {
    const p = props.publication.people[selectedA.value]
    return { term: '本人', description: p?.name ?? '', generationGap: 0, isElder: false }
  }
  return resolveKinshipTermExtended(props.publication, selectedA.value, selectedB.value)
})

interface ExtendedPath {
  isInLaw: boolean
  bloodPath?: KinshipPath
  inLawPath?: { path: string[]; spousesUsed: string[]; commonAncestorId?: string }
}

const relationshipPath = computed<ExtendedPath | null>(() => {
  if (!selectedA.value || !selectedB.value || selectedA.value === selectedB.value) return null
  const found = findRelationshipPathExtended(props.publication, selectedA.value, selectedB.value)
  if (!found) return null
  return {
    isInLaw: found.isInLaw,
    bloodPath: found.bloodPath,
    inLawPath: found.inLawPath,
  }
})

function swap() {
  const tmp = selectedA.value
  selectedA.value = selectedB.value
  selectedB.value = tmp
}

function extractYear(birthStr?: string): number | null {
  if (!birthStr) return null
  const match = birthStr.match(/(\d{4})/)
  return match ? parseInt(match[1], 10) : null
}

const ageComparison = computed(() => {
  const a = personById(selectedA.value)
  const b = personById(selectedB.value)
  const ya = resolvePersonYear(a?.birthYear, a?.birth) ?? extractYear(a?.birth)
  const yb = resolvePersonYear(b?.birthYear, b?.birth) ?? extractYear(b?.birth)
  if (ya !== null && yb !== null) {
    if (ya < yb) return { older: 'A', diff: yb - ya }
    if (yb < ya) return { older: 'B', diff: ya - yb }
  }
  return null
})

const relationshipLineLabel = computed(() => {
  const p = relationshipPath.value
  if (!p) return ''
  if (p.isInLaw) return '姻亲关系'
  if (!p.bloodPath) return '亲属关系'
  if (p.bloodPath.upSteps === 0 || p.bloodPath.downSteps === 0) return '直系血亲'
  return p.bloodPath.isPatrilineal ? '父系血亲' : '母系血亲'
})

const generationLabel = computed(() => {
  const term = result.value
  if (!term) return ''
  if (term.generationGap === 0) return '同辈'
  return `${Math.abs(term.generationGap)}代差`
})

const pathNodes = computed(() => {
  const p = relationshipPath.value
  if (!p) return []
  const bp = p.bloodPath
  const ip = p.inLawPath
  if (bp) {
    return bp.path.map(id => ({
      id,
      person: personById(id),
      isEndpoint: id === selectedA.value || id === selectedB.value,
      isAncestor: id === bp.commonAncestorId,
      isA: id === selectedA.value,
      isB: id === selectedB.value,
      isSpouse: false,
    }))
  }
  if (ip) {
    const spouseSet = new Set(ip.spousesUsed)
    return ip.path.map(id => ({
      id,
      person: personById(id),
      isEndpoint: id === selectedA.value || id === selectedB.value,
      isAncestor: false,
      isA: id === selectedA.value,
      isB: id === selectedB.value,
      isSpouse: spouseSet.has(id),
    }))
  }
  return []
})

const pathDescription = computed(() => {
  const p = relationshipPath.value
  if (!p) return ''
  const aName = personById(selectedA.value)?.name ?? '未知'
  const bName = personById(selectedB.value)?.name ?? '未知'

  const bp = p.bloodPath
  const ip = p.inLawPath

  if (bp) {
    const ancestor = personById(bp.commonAncestorId)
    const ancName = ancestor?.name ?? '未知'
    const upIds = bp.path.slice(1, bp.path.indexOf(bp.commonAncestorId))
    const downIds = bp.path.slice(bp.path.indexOf(bp.commonAncestorId) + 1, -1)

    if (bp.upSteps === 0) {
      return `${bName} 是 ${aName} 的直系后代`
    }
    if (bp.downSteps === 0) {
      return `${aName} 是 ${bName} 的直系后代`
    }

    let desc = `${aName}`
    const upNames = upIds.map(id => personById(id)?.name ?? '未知').join(', ')
    const downNames = downIds.map(id => personById(id)?.name ?? '未知').join(', ')
    if (upNames) desc += ` -> ${upNames}`
    desc += ` -> ${ancName}(共同祖先)`
    if (downNames) desc += ` -> ${downNames}`
    desc += ` -> ${bName}`
    return desc
  }

  if (ip) {
    const pathNames = ip.path
      .map(id => {
        const person = personById(id)
        const name = person?.name ?? '未知'
        if (ip.spousesUsed.includes(id)) return `${name}(配偶)`
        return name
      })
      .join(' -> ')
    return `${aName} 与 ${bName} 通过姻亲关系相连：${pathNames}`
  }

  return ''
})

function selectPersonA(id: string) {
  selectedA.value = id
  searchA.value = ''
  showDropdownA.value = false
}

function selectPersonB(id: string) {
  selectedB.value = id
  searchB.value = ''
  showDropdownB.value = false
}

function genderLabel(g: string): string {
  if (g === 'male') return '男'
  if (g === 'female') return '女'
  return ''
}

function avatarLetter(name: string): string {
  return name?.charAt(0) ?? '?'
}

function avatarToneClass(gender?: string): string {
  return gender === 'female'
    ? 'bg-[var(--color-female-muted)] text-[var(--color-female)]'
    : 'bg-[var(--color-male-muted)] text-[var(--color-male)]'
}
</script>

<template>
  <Teleport to="body">
    <div
      class="fixed inset-0 z-[1000] flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px] sm:p-6"
      @click.self="emit('close')"
    >
      <div
        class="max-h-[min(760px,calc(100dvh-48px))] w-full max-w-[740px] overflow-y-auto rounded-xl border border-border bg-popover text-popover-foreground shadow-lg"
        role="dialog"
        aria-modal="true"
        aria-label="亲属关系计算器"
        @keydown.escape="emit('close')"
      >
        <!-- Header -->
        <div class="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-border bg-popover/95 px-6 py-4 backdrop-blur-sm">
          <div class="flex flex-col gap-0.5">
            <h2 class="m-0 text-base font-semibold tracking-tight text-foreground">亲属称谓推算</h2>
            <p class="m-0 text-xs text-muted-foreground">
              选择两位族人，推算血缘路径、辈分代差与准确称谓
            </p>
          </div>
          <button
            class="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
            type="button"
            aria-label="关闭"
            @click="emit('close')"
          >
            <X class="size-4" />
          </button>
        </div>

        <div class="flex flex-col gap-5 p-6">
          <!-- Person Selectors -->
          <div class="flex flex-col items-stretch gap-3 rounded-xl border border-border bg-muted/35 p-4 sm:flex-row sm:items-start">
            <!-- Person A -->
            <div class="relative flex-1">
              <span class="mb-2 block text-xs font-medium text-muted-foreground">称呼者</span>
              <template v-if="!selectedA">
                <div class="relative flex items-center">
                  <Search class="pointer-events-none absolute left-3 size-4 text-muted-foreground" />
                  <input
                    v-model="searchA"
                    data-plain
                    placeholder="搜索姓名..."
                    class="kinship-selector__input h-9 w-full rounded-md border border-input bg-card pl-9 pr-3 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground hover:border-ring/50 focus:border-ring focus:ring-2 focus:ring-ring/15"
                    @focus="showDropdownA = true"
                    @blur="showDropdownA = false"
                  />
                </div>
                <div
                  v-if="searchA.trim() && showDropdownA"
                  class="absolute left-0 right-0 top-[calc(100%+6px)] z-20 max-h-60 overflow-y-auto rounded-lg border border-border bg-popover p-1 shadow-md"
                >
                  <button
                    v-for="p in filteredA"
                    :key="p.id"
                    type="button"
                    class="kinship-dropdown__item flex w-full cursor-pointer items-center gap-2.5 rounded-md border-0 bg-transparent px-2.5 py-2 text-left text-sm text-foreground transition-colors hover:bg-accent"
                    @mousedown.prevent="selectPersonA(p.id)"
                  >
                    <span
                      class="flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-medium"
                      :class="avatarToneClass(p.gender)"
                    >
                      {{ avatarLetter(p.name) }}
                    </span>
                    <span class="flex min-w-0 flex-col">
                      <span class="truncate font-medium text-foreground">{{ p.name }}</span>
                      <span class="text-[11px] text-muted-foreground">
                        {{ genderLabel(p.gender) }}<template v-if="p.birth"> · {{ extractYear(p.birth) }}</template>
                      </span>
                    </span>
                  </button>
                  <div v-if="filteredA.length === 0" class="py-3 text-center text-xs text-muted-foreground">
                    无结果
                  </div>
                </div>
              </template>
              <template v-else>
                <div
                  class="flex cursor-pointer items-center gap-3 rounded-lg border border-border bg-card px-3 py-2 transition-colors hover:border-foreground/30"
                  title="点击更换人物"
                  @click="selectedA = ''; searchA = ''"
                >
                  <span
                    class="flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold"
                    :class="avatarToneClass(personById(selectedA)?.gender)"
                  >
                    {{ avatarLetter(personById(selectedA)?.name ?? '?') }}
                  </span>
                  <div class="flex min-w-0 flex-1 flex-col">
                    <span class="truncate text-sm font-medium text-foreground">{{ personById(selectedA)?.name }}</span>
                    <span class="truncate text-xs text-muted-foreground">
                      {{ genderLabel(personById(selectedA)?.gender ?? 'unknown') }}
                      <template v-if="personById(selectedA)?.birth"> · {{ personById(selectedA)?.birth }}</template>
                    </span>
                  </div>
                  <span class="shrink-0 rounded-md border border-border bg-muted/60 px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                    更换
                  </span>
                </div>
              </template>
            </div>

            <!-- Swap Button -->
            <button
              class="inline-flex size-9 shrink-0 cursor-pointer items-center justify-center self-center rounded-md border border-input bg-card text-muted-foreground transition-colors hover:bg-accent hover:text-foreground sm:mt-6"
              type="button"
              title="交换 A/B"
              aria-label="交换 A/B"
              @click="swap"
            >
              <ArrowLeftRight class="size-4" />
            </button>

            <!-- Person B -->
            <div class="relative flex-1">
              <span class="mb-2 block text-xs font-medium text-muted-foreground">被称呼者</span>
              <template v-if="!selectedB">
                <div class="relative flex items-center">
                  <Search class="pointer-events-none absolute left-3 size-4 text-muted-foreground" />
                  <input
                    v-model="searchB"
                    data-plain
                    placeholder="搜索姓名..."
                    class="kinship-selector__input h-9 w-full rounded-md border border-input bg-card pl-9 pr-3 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground hover:border-ring/50 focus:border-ring focus:ring-2 focus:ring-ring/15"
                    @focus="showDropdownB = true"
                    @blur="showDropdownB = false"
                  />
                </div>
                <div
                  v-if="searchB.trim() && showDropdownB"
                  class="absolute left-0 right-0 top-[calc(100%+6px)] z-20 max-h-60 overflow-y-auto rounded-lg border border-border bg-popover p-1 shadow-md"
                >
                  <button
                    v-for="p in filteredB"
                    :key="p.id"
                    type="button"
                    class="kinship-dropdown__item flex w-full cursor-pointer items-center gap-2.5 rounded-md border-0 bg-transparent px-2.5 py-2 text-left text-sm text-foreground transition-colors hover:bg-accent"
                    @mousedown.prevent="selectPersonB(p.id)"
                  >
                    <span
                      class="flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-medium"
                      :class="avatarToneClass(p.gender)"
                    >
                      {{ avatarLetter(p.name) }}
                    </span>
                    <span class="flex min-w-0 flex-col">
                      <span class="truncate font-medium text-foreground">{{ p.name }}</span>
                      <span class="text-[11px] text-muted-foreground">
                        {{ genderLabel(p.gender) }}<template v-if="p.birth"> · {{ extractYear(p.birth) }}</template>
                      </span>
                    </span>
                  </button>
                  <div v-if="filteredB.length === 0" class="py-3 text-center text-xs text-muted-foreground">
                    无结果
                  </div>
                </div>
              </template>
              <template v-else>
                <div
                  class="flex cursor-pointer items-center gap-3 rounded-lg border border-border bg-card px-3 py-2 transition-colors hover:border-foreground/30"
                  title="点击更换人物"
                  @click="selectedB = ''; searchB = ''"
                >
                  <span
                    class="flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold"
                    :class="avatarToneClass(personById(selectedB)?.gender)"
                  >
                    {{ avatarLetter(personById(selectedB)?.name ?? '?') }}
                  </span>
                  <div class="flex min-w-0 flex-1 flex-col">
                    <span class="truncate text-sm font-medium text-foreground">{{ personById(selectedB)?.name }}</span>
                    <span class="truncate text-xs text-muted-foreground">
                      {{ genderLabel(personById(selectedB)?.gender ?? 'unknown') }}
                      <template v-if="personById(selectedB)?.birth"> · {{ personById(selectedB)?.birth }}</template>
                    </span>
                  </div>
                  <span class="shrink-0 rounded-md border border-border bg-muted/60 px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                    更换
                  </span>
                </div>
              </template>
            </div>
          </div>

          <!-- Result -->
          <div
            v-if="selectedA && selectedB && result"
            class="rounded-xl border border-border bg-muted/30 px-6 py-7 text-center"
          >
            <div class="mb-2 flex flex-wrap items-center justify-center gap-1.5 text-sm text-muted-foreground">
              <span class="font-semibold text-foreground">{{ selectedAPerson?.name ?? '未知' }}</span>
              <span>称呼</span>
              <span class="font-semibold text-foreground">{{ selectedBPerson?.name ?? '未知' }}</span>
            </div>
            <div class="kinship-result__term text-4xl font-bold tracking-wider text-primary sm:text-5xl">
              {{ result.term }}
            </div>
            <div v-if="result.description" class="mt-2 text-sm text-muted-foreground">
              {{ result.description }}
            </div>

            <div class="mt-5 flex flex-wrap items-center justify-center gap-2">
              <BaseTag v-if="relationshipPath?.bloodPath?.commonAncestorId" size="sm" outlined>
                <GitFork class="mr-1 size-3" />
                共同祖先：{{ personById(relationshipPath.bloodPath.commonAncestorId)?.name ?? '未知' }}
              </BaseTag>
              <BaseTag v-if="ageComparison" size="sm" outlined>
                <Clock class="mr-1 size-3" />
                {{ ageComparison.older === 'A' ? personById(selectedA)?.name : personById(selectedB)?.name }} 年长 {{ ageComparison.diff }} 岁
              </BaseTag>
              <BaseTag
                v-if="relationshipPath"
                size="sm"
                :variant="relationshipPath.isInLaw ? 'accent' : 'neutral'"
                outlined
              >
                <Users class="mr-1 size-3" />
                {{ relationshipLineLabel }} · {{ generationLabel }}
              </BaseTag>
            </div>
          </div>

          <!-- Relationship Path Chain -->
          <div v-if="selectedA && selectedB && pathNodes.length > 0" class="border-t border-border pt-4">
            <div class="mb-3 text-xs font-medium tracking-wide text-muted-foreground">关系路径</div>
            <div class="flex items-center justify-center overflow-x-auto rounded-xl border border-border bg-muted/30 px-4 py-5">
              <template v-for="(node, idx) in pathNodes" :key="node.id">
                <div
                  class="relative flex shrink-0 flex-col items-center gap-1.5 pt-3"
                  :class="{
                    'kinship-path-node--endpoint': node.isEndpoint,
                    'kinship-path-node--ancestor': node.isAncestor,
                    'kinship-path-node--spouse': node.isSpouse,
                  }"
                >
                  <span
                    v-if="node.isA"
                    class="absolute top-0 whitespace-nowrap rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-medium leading-none text-primary-foreground"
                  >
                    称呼者
                  </span>
                  <span
                    v-else-if="node.isB"
                    class="absolute top-0 whitespace-nowrap rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-medium leading-none text-primary-foreground"
                  >
                    被称呼者
                  </span>
                  <span
                    v-else-if="node.isAncestor"
                    class="absolute top-0 whitespace-nowrap rounded-full bg-warning/15 px-1.5 py-0.5 text-[10px] font-medium leading-none text-warning"
                  >
                    共同祖先
                  </span>
                  <span
                    v-else-if="node.isSpouse"
                    class="absolute top-0 whitespace-nowrap rounded-full bg-destructive/12 px-1.5 py-0.5 text-[10px] font-medium leading-none text-destructive"
                  >
                    配偶
                  </span>

                  <span
                    class="flex size-9 items-center justify-center rounded-full text-xs font-semibold"
                    :class="[
                      avatarToneClass(node.person?.gender),
                      node.isEndpoint ? 'ring-2 ring-primary ring-offset-2 ring-offset-background' : '',
                      node.isSpouse ? 'border-2 border-dashed border-destructive/60' : '',
                    ]"
                  >
                    {{ avatarLetter(node.person?.name ?? '?') }}
                  </span>
                  <span class="max-w-16 truncate text-center text-xs font-medium text-foreground">
                    {{ node.person?.name }}
                  </span>
                </div>
                <div v-if="idx < pathNodes.length - 1" class="shrink-0 px-2 text-muted-foreground">
                  <ArrowRight class="size-3.5" />
                </div>
              </template>
            </div>
            <p v-if="pathDescription" class="mt-3 mb-0 text-center text-xs leading-relaxed text-muted-foreground">
              {{ pathDescription }}
            </p>
          </div>

          <!-- No Relationship Found -->
          <BaseEmptyState
            v-if="selectedA && selectedB && !result"
            icon="alert-circle"
            title="未找到这两位族人之间的直接关系"
            description="可能归属不同支系分支，或暂无血缘与配偶纽带关联"
          />

          <!-- Empty State -->
          <BaseEmptyState
            v-if="!selectedA || !selectedB"
            icon="users"
            title="选择两位族人，推算两者之间的宗亲称谓"
            description="支持直系血亲、旁系五服以及姻亲关系的路径推演"
          />
        </div>
      </div>
    </div>
  </Teleport>
</template>
