<script setup lang="ts">
import { Search, X } from 'lucide-vue-next'
import type { PublicationSummary } from '../api/publication'
import AppSelect, { type AppSelectOption } from './AppSelect.vue'
import BaseButton from './BaseButton.vue'
import BaseEmptyState from './BaseEmptyState.vue'
import PublicationCard from './PublicationCard.vue'

defineProps<{
  title: string
  publications: PublicationSummary[]
  filteredPublications: PublicationSummary[]
  pinnedIds?: number[]
  pinnedOnly?: boolean
  searchQuery: string
  sortBy: string
  sortOptions: AppSelectOption[]
  openingId: number | null
  deletingId: number | null
}>()

defineEmits<{
  (event: 'update:searchQuery', value: string): void
  (event: 'update:sortBy', value: string): void
  (event: 'update:pinnedOnly', value: boolean): void
  (event: 'toggle-pin', id: number): void
  (event: 'open', id: number): void
  (event: 'open-book-editor', id: number): void
  (event: 'open-activity', id: number): void
  (event: 'open-stats', id: number): void
  (event: 'edit', publication: PublicationSummary): void
  (event: 'open-collaborators', id: number): void
  (event: 'open-share', id: number): void
  (event: 'request-delete', id: number): void
}>()
</script>

<template>
  <section class="tone-archive-section">
    <!-- 统一工具栏：无重复标题/徽章，左搜索槽 + 右排序 -->
    <div class="mb-5 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
      <div class="tone-input-group tone-search-box flex w-full items-center gap-2 px-3 sm:max-w-sm">
        <Search :stroke-width="1.5" class="size-4 shrink-0 text-[var(--tone-ink-faint)]" />
        <input
          :value="searchQuery"
          data-plain
          data-slot="search-input"
          type="text"
          placeholder="搜索族谱名称、堂号、祖籍..."
          class="tone-input search-input"
          @input="$emit('update:searchQuery', ($event.target as HTMLInputElement).value)"
        />
        <button
          v-if="searchQuery"
          data-slot="clear-search"
          type="button"
          class="tone-btn clear-search-btn tone-focus flex size-5 shrink-0 cursor-pointer items-center justify-center border-0 bg-transparent p-0"
          title="清除搜索"
          aria-label="清除搜索"
          @click="$emit('update:searchQuery', '')"
        >
          <X :stroke-width="1.5" class="size-3.5" />
        </button>
      </div>

      <div class="flex items-center gap-2">
        <div
          v-if="pinnedIds && pinnedIds.length > 0"
          class="inline-flex h-9 items-center rounded-lg bg-muted p-0.5"
          role="tablist"
          aria-label="置顶筛选"
        >
          <button
            type="button"
            role="tab"
            :aria-selected="!pinnedOnly"
            class="tone-focus h-8 cursor-pointer rounded-md border-0 px-2.5 text-xs transition-colors"
            :class="!pinnedOnly ? 'bg-background font-semibold text-foreground shadow-xs' : 'bg-transparent text-muted-foreground hover:text-foreground'"
            @click="$emit('update:pinnedOnly', false)"
          >
            全部
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="Boolean(pinnedOnly)"
            class="tone-focus h-8 cursor-pointer rounded-md border-0 px-2.5 text-xs tabular-nums transition-colors"
            :class="pinnedOnly ? 'bg-background font-semibold text-foreground shadow-xs' : 'bg-transparent text-muted-foreground hover:text-foreground'"
            @click="$emit('update:pinnedOnly', true)"
          >
            已置顶 {{ pinnedIds.length }}
          </button>
        </div>

        <div class="sort-select-wrapper min-w-[132px]">
          <AppSelect
            :modelValue="sortBy"
            :options="sortOptions"
            @update:model-value="$emit('update:sortBy', $event)"
          />
        </div>
      </div>
    </div>

    <BaseEmptyState
      v-if="filteredPublications.length === 0"
      icon="search"
      size="md"
      dashed
      :title="`未找到与 “${searchQuery}” 相关的族谱`"
      description="尝试更换堂号、祖籍或谱名关键词"
    >
      <BaseButton variant="secondary" size="sm" @click="$emit('update:searchQuery', '')">清除搜索关键词</BaseButton>
    </BaseEmptyState>

    <div v-else class="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
      <PublicationCard
        v-for="pub in filteredPublications"
        :key="pub.id"
        :publication="pub"
        :pinned="Boolean(pinnedIds?.includes(pub.id))"
        :openingId="openingId"
        :deletingId="deletingId"
        @toggle-pin="$emit('toggle-pin', $event)"
        @open="$emit('open', $event)"
        @open-book-editor="$emit('open-book-editor', $event)"
        @open-activity="$emit('open-activity', $event)"
        @open-stats="$emit('open-stats', $event)"
        @edit="$emit('edit', $event)"
        @open-collaborators="$emit('open-collaborators', $event)"
        @open-share="$emit('open-share', $event)"
        @request-delete="$emit('request-delete', $event)"
      />
    </div>
  </section>
</template>

<style scoped>
.tone-search-box {
  height: 36px;
  border-radius: var(--tone-radius-md);
  corner-shape: var(--tone-corner-shape);
  background-color: var(--tone-bg-surface);
  border: 1px solid var(--tone-border);
  box-shadow: none;
  transition: border-color var(--duration-fast) ease, box-shadow var(--duration-fast) ease;
}

.tone-search-box:hover {
  border-color: var(--tone-border-strong);
}

.tone-search-box:focus-within {
  border-color: var(--tone-border-hover);
  box-shadow: var(--tone-shadow-input-focus);
}

.tone-search-box > .search-input,
.tone-search-box > .search-input:focus,
.tone-search-box > .search-input:focus-visible {
  height: 100%;
  min-height: 0;
  width: 100%;
  min-width: 0;
  padding: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  box-shadow: none;
  outline: none;
  color: var(--tone-ink);
  font-size: var(--tone-text-sm);
}

.tone-search-box > .search-input::placeholder {
  color: var(--tone-ink-faint);
}

.clear-search-btn {
  border-radius: var(--tone-radius-sm);
  corner-shape: var(--tone-corner-shape);
  color: var(--tone-ink-faint);
}

.clear-search-btn:hover {
  background-color: var(--tone-bg-hover);
  color: var(--tone-ink);
}
</style>
