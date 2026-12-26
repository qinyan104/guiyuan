<script setup lang="ts">
import { BookOpen, Loader2, Search, User, X } from 'lucide-vue-next'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { Button } from '@/components/ui/button'
import { getUserErrorMessage } from '../api/http'
import { searchApi, type PersonHit, type PublicationHit, type SearchResult } from '../api/search'

const props = withDefaults(
  defineProps<{
    iconTrigger?: boolean
  }>(),
  {
    iconTrigger: false,
  },
)

const router = useRouter()

const query = ref('')
const results = ref<SearchResult>({ publications: [], persons: [] })
const isOpen = ref(false)
const dialogOpen = ref(false)
const isLoading = ref(false)
const hasSearched = ref(false)
const searchError = ref<string | null>(null)

const inputRef = ref<HTMLInputElement | null>(null)
const rootRef = ref<HTMLElement | null>(null)

let debounceTimer: ReturnType<typeof setTimeout> | null = null
let searchRequestId = 0

function debouncedSearch() {
  if (debounceTimer) clearTimeout(debounceTimer)
  const requestId = ++searchRequestId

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
      const nextResults = await searchApi(trimmed)
      if (requestId !== searchRequestId) return
      results.value = nextResults
      searchError.value = null
      hasSearched.value = true
      isOpen.value = true
    } catch (err: unknown) {
      if (requestId !== searchRequestId) return
      results.value = { publications: [], persons: [] }
      searchError.value = getUserErrorMessage(err, '搜索失败，请稍后重试')
      hasSearched.value = true
      isOpen.value = true
    } finally {
      if (requestId === searchRequestId) isLoading.value = false
    }
  }, 300)
}

watch(
  query,
  () => {
    debouncedSearch()
  },
  { flush: 'sync' },
)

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
    dialogOpen.value = false
    inputRef.value?.blur()
  }
}

function openSearchDialog() {
  dialogOpen.value = true
  isOpen.value = true
  nextTick(() => {
    inputRef.value?.focus()
  })
}

function closeSearchDialog() {
  dialogOpen.value = false
  isOpen.value = false
}

function onDocumentClick(e: MouseEvent) {
  if (!props.iconTrigger && isOpen.value && rootRef.value && !rootRef.value.contains(e.target as Node)) {
    isOpen.value = false
  }
}

function navigateToPublication(hit: PublicationHit) {
  isOpen.value = false
  dialogOpen.value = false
  router.push({ name: 'workbench', params: { id: hit.id } })
}

function navigateToPerson(hit: PersonHit) {
  isOpen.value = false
  dialogOpen.value = false
  router.push({
    name: 'workbench',
    params: { id: hit.publicationId },
    query: { personId: hit.personId },
  })
}

const hasResults = computed(() => results.value.publications.length > 0 || results.value.persons.length > 0)

function clearQuery() {
  query.value = ''
  if (!props.iconTrigger) isOpen.value = false
  inputRef.value?.focus()
}

function onGlobalKeydown(e: KeyboardEvent) {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault()
    if (props.iconTrigger) {
      if (dialogOpen.value) {
        closeSearchDialog()
      } else {
        openSearchDialog()
      }
      return
    }
    inputRef.value?.focus()
    isOpen.value = true
  } else if (e.key === 'Escape' && dialogOpen.value) {
    closeSearchDialog()
  }
}

onMounted(() => {
  document.addEventListener('click', onDocumentClick, { capture: true })
  document.addEventListener('keydown', onGlobalKeydown)
})

onBeforeUnmount(() => {
  searchRequestId += 1
  document.removeEventListener('click', onDocumentClick, { capture: true })
  document.removeEventListener('keydown', onGlobalKeydown)
  if (debounceTimer) clearTimeout(debounceTimer)
})
</script>

<template>
  <!-- 极简图标触发模式（侧栏顶行使用，点击或 ⌘K 弹出居中搜索面板） -->
  <template v-if="props.iconTrigger">
    <Button
      variant="ghost"
      size="icon-sm"
      type="button"
      class="size-7 rounded-md text-muted-foreground hover:text-foreground"
      aria-label="搜索族谱与人物"
      title="搜索族谱与人物 (⌘K)"
      @click="openSearchDialog"
    >
      <Search class="size-3.5" />
    </Button>

    <Teleport to="body">
      <Transition name="fade">
        <div
          v-if="dialogOpen"
          class="fixed inset-0 z-[2200] flex items-start justify-center bg-foreground/20 px-4 pt-[14vh] backdrop-blur-xs"
          @mousedown.self="closeSearchDialog"
        >
          <div class="w-full max-w-lg overflow-hidden rounded-xl border border-border bg-popover text-popover-foreground shadow-lg">
            <div class="flex h-12 items-center gap-2.5 border-b border-border px-3.5">
              <Search class="size-4 shrink-0 text-muted-foreground" />
              <input
                ref="inputRef"
                v-model="query"
                data-plain
                type="text"
                class="search-input h-full w-full min-w-0 border-0 bg-transparent p-0 text-sm text-foreground outline-none placeholder:text-muted-foreground focus:border-0 focus:shadow-none focus:ring-0"
                placeholder="搜索族谱名称、堂号或人物姓名..."
                @keydown="onKeydown"
              />
              <Loader2 v-if="isLoading" class="size-4 shrink-0 animate-spin text-muted-foreground" />
              <button
                v-else-if="query"
                type="button"
                class="flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
                aria-label="清空搜索"
                @click="clearQuery"
              >
                <X class="size-3.5" />
              </button>
              <kbd class="pointer-events-none inline-flex h-5 shrink-0 items-center rounded border border-border bg-muted/60 px-1.5 font-mono text-[10px] text-muted-foreground">
                ESC
              </kbd>
            </div>

            <div class="search-dropdown max-h-[360px] overflow-y-auto p-2">
              <div v-if="!query.trim()" class="py-8 text-center text-xs text-muted-foreground">
                输入关键词即可快速定位族谱或人物节点
              </div>

              <div v-else-if="isLoading" class="py-8 text-center text-xs text-muted-foreground">
                搜索中...
              </div>

              <div v-else-if="searchError" class="py-8 text-center text-xs text-destructive">
                {{ searchError }}
              </div>

              <div v-else-if="hasSearched && !hasResults" class="py-8 text-center text-xs text-muted-foreground">
                无搜索结果
              </div>

              <template v-else-if="hasResults">
                <div v-if="results.publications.length > 0" class="py-1">
                  <div class="px-2 py-1 text-[11px] font-medium text-muted-foreground">族谱</div>
                  <button
                    v-for="hit in results.publications"
                    :key="'pub-' + hit.id"
                    type="button"
                    class="result-item flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition-colors hover:bg-accent"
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
                    class="result-item flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition-colors hover:bg-accent"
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
          </div>
        </div>
      </Transition>
    </Teleport>
  </template>

  <!-- 默认内联输入框模式 -->
  <div v-else ref="rootRef" class="relative w-full">
    <div
      class="flex h-8.5 w-full items-center gap-2 rounded-lg border border-border/75 bg-card/90 px-2.5 shadow-2xs transition-colors hover:border-border hover:bg-card focus-within:border-ring focus-within:bg-card focus-within:ring-2 focus-within:ring-ring/15"
    >
      <Search class="size-3.5 shrink-0 text-muted-foreground" />
      <input
        ref="inputRef"
        v-model="query"
        data-plain
        type="text"
        class="search-input h-full w-full min-w-0 border-0 bg-transparent p-0 text-xs text-foreground outline-none placeholder:text-muted-foreground/85 focus:border-0 focus:shadow-none focus:ring-0"
        placeholder="搜索族谱与人物..."
        @focus="onFocus"
        @blur="onBlur"
        @keydown="onKeydown"
      />
      <Loader2 v-if="isLoading" class="size-3.5 shrink-0 animate-spin text-muted-foreground" />
      <button
        v-else-if="query"
        type="button"
        class="flex size-4 shrink-0 cursor-pointer items-center justify-center rounded-xs text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        title="清空搜索"
        aria-label="清空搜索"
        @mousedown.prevent="clearQuery"
      >
        <X class="size-3" />
      </button>
      <kbd
        v-else
        class="pointer-events-none hidden h-4.5 shrink-0 items-center rounded border border-border/80 bg-muted/60 px-1 font-mono text-[10px] font-medium text-muted-foreground select-none sm:inline-flex"
      >
        ⌘K
      </kbd>
    </div>

    <Transition name="fade">
      <div
        v-if="isOpen && query.trim()"
        class="search-dropdown absolute top-[calc(100%+6px)] right-0 z-[2100] max-h-[400px] w-80 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-xl border border-border bg-popover p-1.5 text-popover-foreground shadow-md"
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
