<script setup lang="ts">
import { BookOpen, Loader2, Search, User } from 'lucide-vue-next'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { getUserErrorMessage } from '../api/http'
import { searchApi, type PersonHit, type PublicationHit, type SearchResult } from '../api/search'

const router = useRouter()

const query = ref('')
const results = ref<SearchResult>({ publications: [], persons: [] })
const isOpen = ref(false)
const isLoading = ref(false)
const hasSearched = ref(false)
const searchError = ref<string | null>(null)

const inputRef = ref<HTMLInputElement | null>(null)
const rootRef = ref<HTMLElement | null>(null)

let debounceTimer: ReturnType<typeof setTimeout> | null = null

function debouncedSearch() {
  if (debounceTimer) clearTimeout(debounceTimer)

  const trimmed = query.value.trim()

  if (!trimmed) {
    results.value = { publications: [], persons: [] }
    hasSearched.value = false
    searchError.value = null
    isLoading.value = false
    return
  }

  isLoading.value = true
  debounceTimer = setTimeout(async () => {
    try {
      results.value = await searchApi(trimmed)
      searchError.value = null
      hasSearched.value = true
      isOpen.value = true
    } catch (err: unknown) {
      results.value = { publications: [], persons: [] }
      searchError.value = getUserErrorMessage(err, '搜索失败，请稍后重试')
      hasSearched.value = true
      isOpen.value = true
    } finally {
      isLoading.value = false
    }
  }, 300)
}

watch(query, () => {
  debouncedSearch()
})

function onFocus() {
  if (query.value.trim() && hasSearched.value) {
    isOpen.value = true
  }
}

function onBlur() {
  setTimeout(() => {
    if (!rootRef.value?.contains(document.activeElement)) {
      isOpen.value = false
    }
  }, 200)
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    isOpen.value = false
    inputRef.value?.blur()
  }
}

function onDocumentClick(e: MouseEvent) {
  if (isOpen.value && rootRef.value && !rootRef.value.contains(e.target as Node)) {
    isOpen.value = false
  }
}

function navigateToPublication(hit: PublicationHit) {
  isOpen.value = false
  router.push({ name: 'workbench', params: { id: hit.id } })
}

function navigateToPerson(hit: PersonHit) {
  isOpen.value = false
  router.push({
    name: 'workbench',
    params: { id: hit.publicationId },
    query: { personId: hit.personId },
  })
}

const hasResults = computed(() => results.value.publications.length > 0 || results.value.persons.length > 0)

function onGlobalKeydown(e: KeyboardEvent) {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault()
    inputRef.value?.focus()
    isOpen.value = true
  }
}

onMounted(() => {
  document.addEventListener('click', onDocumentClick, { capture: true })
  document.addEventListener('keydown', onGlobalKeydown)
})

onBeforeUnmount(() => {
  document.removeEventListener('click', onDocumentClick, { capture: true })
  document.removeEventListener('keydown', onGlobalKeydown)
  if (debounceTimer) clearTimeout(debounceTimer)
})
</script>

<template>
  <div ref="rootRef" class="relative w-full max-w-sm">
    <div
      class="flex h-9 w-full items-center gap-2 rounded-md border border-input bg-background/70 px-3 transition-colors hover:border-ring/50 focus-within:border-ring focus-within:bg-card focus-within:ring-2 focus-within:ring-ring/15"
    >
      <Search class="size-4 shrink-0 text-muted-foreground" />
      <input
        ref="inputRef"
        v-model="query"
        data-plain
        type="text"
        class="search-input h-full w-full min-w-0 border-0 bg-transparent p-0 text-sm text-foreground outline-none placeholder:text-muted-foreground focus:border-0 focus:shadow-none focus:ring-0"
        placeholder="搜索族谱与人物..."
        @focus="onFocus"
        @blur="onBlur"
        @keydown="onKeydown"
      />
      <Loader2 v-if="isLoading" class="size-3.5 shrink-0 animate-spin text-muted-foreground" />
      <kbd
        v-else
        class="pointer-events-none hidden h-5 shrink-0 items-center rounded border border-border bg-card px-1.5 font-mono text-[11px] font-medium text-muted-foreground select-none sm:inline-flex"
      >
        ⌘K
      </kbd>
    </div>

    <Transition name="fade">
      <div
        v-if="isOpen && query.trim()"
        class="search-dropdown absolute top-[calc(100%+6px)] right-0 left-0 z-[2100] max-h-[400px] overflow-y-auto rounded-xl border border-border bg-popover p-1.5 text-popover-foreground shadow-md"
      >
        <div v-if="isLoading" class="py-6 text-center text-xs text-muted-foreground">
          搜索中...
        </div>

        <div v-else-if="searchError" class="py-6 text-center text-xs text-destructive">
          {{ searchError }}
        </div>

        <div v-else-if="hasSearched && !hasResults" class="py-6 text-center text-xs text-muted-foreground">
          无搜索结果
        </div>

        <template v-else-if="hasResults">
          <div v-if="results.publications.length > 0" class="py-1">
            <div class="px-2 py-1 text-[11px] font-medium text-muted-foreground">族谱</div>
            <button
              v-for="hit in results.publications"
              :key="'pub-' + hit.id"
              type="button"
              class="result-item flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-sm transition-colors hover:bg-accent"
              @mousedown.prevent="navigateToPublication(hit)"
            >
              <div class="flex size-7 shrink-0 items-center justify-center rounded-md bg-muted text-primary">
                <BookOpen class="size-3.5" />
              </div>
              <div class="flex min-w-0 flex-1 flex-col">
                <span class="truncate text-sm font-medium text-foreground">{{ hit.title }}</span>
                <span v-if="hit.subtitle" class="truncate text-xs text-muted-foreground">{{ hit.subtitle }}</span>
              </div>
            </button>
          </div>

          <div v-if="results.persons.length > 0" class="border-t border-border/70 py-1">
            <div class="px-2 py-1 text-[11px] font-medium text-muted-foreground">人物</div>
            <button
              v-for="hit in results.persons"
              :key="'person-' + hit.personId"
              type="button"
              class="result-item flex w-full cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-sm transition-colors hover:bg-accent"
              @mousedown.prevent="navigateToPerson(hit)"
            >
              <div class="flex size-7 shrink-0 items-center justify-center rounded-md bg-muted text-primary">
                <User class="size-3.5" />
              </div>
              <div class="flex min-w-0 flex-1 flex-col">
                <span class="truncate text-sm font-medium text-foreground">{{ hit.name }}</span>
                <span class="truncate text-xs text-muted-foreground">{{ hit.publicationTitle }}</span>
              </div>
            </button>
          </div>
        </template>
      </div>
    </Transition>
  </div>
</template>
