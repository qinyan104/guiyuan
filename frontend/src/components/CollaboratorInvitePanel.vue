<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import { Info, Loader2, Plus, Search, UserPlus, X } from 'lucide-vue-next'
import AppSelect from './AppSelect.vue'
import CollaboratorRoleGuide from './CollaboratorRoleGuide.vue'
import type { UserSearchResult } from '../api/accessManage'
import BaseButton from './BaseButton.vue'

defineProps<{
  searchQuery: string
  searchResults: UserSearchResult[]
  selectedUser: UserSearchResult | null
  newRole: 'EDITOR' | 'VIEWER'
  searching: boolean
  adding: boolean
}>()

const emit = defineEmits<{
  (event: 'update:searchQuery', value: string): void
  (event: 'update:newRole', value: 'EDITOR' | 'VIEWER'): void
  (event: 'search-input'): void
  (event: 'select-user', user: UserSearchResult): void
  (event: 'clear-selected-user'): void
  (event: 'close-results'): void
  (event: 'add'): void
}>()

const showRoleGuide = ref(false)
const searchContainer = ref<HTMLElement | null>(null)

function avatarLetter(name: string | undefined): string {
  return name && name.length > 0 ? name.charAt(0).toUpperCase() : '?'
}

function handleQueryInput(event: Event) {
  emit('update:searchQuery', (event.target as HTMLInputElement).value)
  emit('search-input')
}

function handleClickOutside(event: MouseEvent) {
  if (searchContainer.value && !searchContainer.value.contains(event.target as Node)) {
    emit('close-results')
  }
}

onMounted(() => window.addEventListener('click', handleClickOutside))
onUnmounted(() => window.removeEventListener('click', handleClickOutside))
</script>

<template>
  <section class="rounded-xl border border-border bg-card p-5">
    <div class="mb-3 flex items-center justify-between gap-2">
      <div class="flex items-center gap-2 text-sm font-semibold text-foreground">
        <UserPlus class="size-4 text-muted-foreground" />
        <span>邀请协作者</span>
      </div>
      <button
        type="button"
        class="role-guide-toggle inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-xs font-medium text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground"
        @click="showRoleGuide = !showRoleGuide"
      >
        <Info class="size-3.5" />
        <span>权限说明</span>
      </button>
    </div>

    <CollaboratorRoleGuide :visible="showRoleGuide" />

    <div ref="searchContainer" class="relative">
      <div class="grid grid-cols-1 gap-2.5 sm:grid-cols-[1fr_auto]">
        <div
          class="flex min-h-10 items-center gap-2.5 rounded-full border px-3.5 transition-colors"
          :class="
            selectedUser
              ? 'border-primary/40 bg-muted'
              : 'border-transparent bg-muted focus-within:border-ring focus-within:bg-background focus-within:ring-2 focus-within:ring-ring/20'
          "
        >
          <template v-if="selectedUser">
            <div class="flex flex-1 items-center gap-2 py-1">
              <span class="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
                {{ avatarLetter(selectedUser.nickname) }}
              </span>
              <span class="text-sm font-medium text-foreground">{{ selectedUser.nickname }}</span>
              <span class="text-xs text-muted-foreground">@{{ selectedUser.username }}</span>
              <button
                type="button"
                class="chip-remove ml-auto inline-flex size-5 cursor-pointer items-center justify-center rounded-full border-0 bg-background text-muted-foreground transition-colors hover:bg-destructive hover:text-destructive-foreground"
                title="取消选择"
                aria-label="取消选择"
                @click="$emit('clear-selected-user')"
              >
                <X class="size-3" />
              </button>
            </div>
          </template>
          <template v-else>
            <Search class="size-4 shrink-0 text-muted-foreground" />
            <input
              :value="searchQuery"
              data-plain
              type="text"
              class="search-input flex-1 border-0 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
              placeholder="搜索用户名或昵称..."
              @input="handleQueryInput"
            />
            <Loader2 v-if="searching" class="size-4 shrink-0 animate-spin text-muted-foreground" />
          </template>
        </div>

        <div class="flex items-center justify-between gap-2 sm:justify-start">
          <AppSelect
            :modelValue="newRole"
            variant="inline"
            :options="[{ value: 'EDITOR', label: '编辑者' }, { value: 'VIEWER', label: '浏览者' }]"
            @update:model-value="$emit('update:newRole', $event as 'EDITOR' | 'VIEWER')"
          />
          <BaseButton
            variant="primary"
            size="sm"
            :disabled="!selectedUser || adding"
            @click="$emit('add')"
          >
            <Plus class="size-3.5" />
            <span>{{ adding ? '添加中' : '邀请' }}</span>
          </BaseButton>
        </div>

        <div
          v-if="searchResults.length > 0 && !selectedUser"
          class="absolute left-0 right-0 top-[calc(100%+6px)] z-30 max-h-60 overflow-y-auto rounded-xl border border-border bg-card p-1 shadow-md"
        >
          <div
            v-for="u in searchResults"
            :key="u.id"
            class="search-item flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 transition-colors hover:bg-muted"
            @click="$emit('select-user', u)"
          >
            <span class="flex size-7 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold text-foreground">
              {{ avatarLetter(u.nickname) }}
            </span>
            <div class="flex min-w-0 flex-col">
              <span class="truncate text-sm font-medium text-foreground">{{ u.nickname }}</span>
              <span class="truncate text-xs text-muted-foreground">@{{ u.username }}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
