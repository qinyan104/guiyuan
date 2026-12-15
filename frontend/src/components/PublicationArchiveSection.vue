<script setup lang="ts">
import { Search, X } from 'lucide-vue-next'
import { Badge } from '@/components/ui/badge'
import type { PublicationSummary } from '../api/publication'
import AppSelect, { type AppSelectOption } from './AppSelect.vue'
import BaseButton from './BaseButton.vue'
import BaseEmptyState from './BaseEmptyState.vue'
import PublicationCard from './PublicationCard.vue'

defineProps<{
  title: string
  publications: PublicationSummary[]
  filteredPublications: PublicationSummary[]
  searchQuery: string
  sortBy: string
  sortOptions: AppSelectOption[]
  openingId: number | null
  deleteConfirmId: number | null
  deletingId: number | null
}>()

defineEmits<{
  (event: 'update:searchQuery', value: string): void
  (event: 'update:sortBy', value: string): void
  (event: 'open', id: number): void
  (event: 'open-book-editor', id: number): void
  (event: 'open-activity', id: number): void
  (event: 'open-stats', id: number): void
  (event: 'edit', publication: PublicationSummary): void
  (event: 'open-collaborators', id: number): void
  (event: 'open-share', id: number): void
  (event: 'request-delete', id: number): void
  (event: 'confirm-delete', id: number): void
  (event: 'cancel-delete'): void
}>()
</script>

<template>
  <section>
    <div class="mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
      <div class="flex items-center gap-2">
        <h2 class="m-0 font-sans text-sm font-semibold text-foreground">{{ title }}</h2>
        <Badge variant="secondary" size="sm">
          <span v-if="searchQuery">{{ filteredPublications.length }} / {{ publications.length }} 部</span>
          <span v-else>{{ publications.length }} 部</span>
        </Badge>
      </div>

      <div class="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div class="relative flex h-9 w-full items-center gap-2 rounded-md border border-input bg-card px-3 transition-colors hover:border-ring/50 focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/15 sm:w-72">
          <Search class="size-4 shrink-0 text-muted-foreground" />
          <input
            :value="searchQuery"
            data-plain
            type="text"
            placeholder="搜索族谱名称、堂号、郡望祖籍..."
            class="search-input h-full w-full min-w-0 border-0 bg-transparent p-0 text-sm text-foreground outline-none placeholder:text-muted-foreground focus:border-0 focus:shadow-none"
            @input="$emit('update:searchQuery', ($event.target as HTMLInputElement).value)"
          />
          <button
            v-if="searchQuery"
            type="button"
            class="clear-search-btn flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-sm text-muted-foreground hover:bg-accent hover:text-foreground"
            title="清除搜索"
            aria-label="清除搜索"
            @click="$emit('update:searchQuery', '')"
          >
            <X class="size-3.5" />
          </button>
        </div>

        <div class="sort-select-wrapper min-w-[128px]">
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
      description="建议更换堂号、祖籍或谱名关键词，或者清除筛选条件"
    >
      <BaseButton variant="secondary" size="sm" @click="$emit('update:searchQuery', '')">清除搜索关键词</BaseButton>
    </BaseEmptyState>

    <div v-else class="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
      <PublicationCard
        v-for="pub in filteredPublications"
        :key="pub.id"
        :publication="pub"
        :openingId="openingId"
        :deleteConfirmId="deleteConfirmId"
        :deletingId="deletingId"
        @open="$emit('open', $event)"
        @open-book-editor="$emit('open-book-editor', $event)"
        @open-activity="$emit('open-activity', $event)"
        @open-stats="$emit('open-stats', $event)"
        @edit="$emit('edit', $event)"
        @open-collaborators="$emit('open-collaborators', $event)"
        @open-share="$emit('open-share', $event)"
        @request-delete="$emit('request-delete', $event)"
        @confirm-delete="$emit('confirm-delete', $event)"
        @cancel-delete="$emit('cancel-delete')"
      />
    </div>
  </section>
</template>
