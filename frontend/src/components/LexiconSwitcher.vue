<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { BookOpen, Check } from 'lucide-vue-next'
import { useLexiconStore, type LexiconId } from '../stores/lexicon'

const lexiconStore = useLexiconStore()
const currentLexiconId = computed(() => lexiconStore.currentLexiconId)
const lexicons = computed(() => lexiconStore.lexicons)

const open = ref(false)
const root = ref<HTMLElement | null>(null)

function selectLexicon(id: LexiconId) {
  lexiconStore.setLexicon(id)
  open.value = false
}

function toggle() {
  open.value = !open.value
}

function onClickOutside(e: MouseEvent) {
  if (open.value && root.value && !root.value.contains(e.target as Node)) {
    open.value = false
  }
}

onMounted(() => {
  document.addEventListener('click', onClickOutside, { capture: true })
})

onBeforeUnmount(() => {
  document.removeEventListener('click', onClickOutside, { capture: true })
})
</script>

<template>
  <div ref="root" class="relative inline-block">
    <button
      class="inline-flex size-9 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      type="button"
      title="切换语境风格"
      aria-label="切换语境风格"
      @click="toggle"
    >
      <BookOpen class="size-4.5" />
    </button>

    <Transition name="popover-fade">
      <div
        v-if="open"
        class="absolute right-0 top-[calc(100%+10px)] z-50 w-64 origin-top-right rounded-xl border border-border bg-card p-1.5 shadow-lg"
      >
        <div class="px-2.5 py-1.5">
          <span class="text-xs font-semibold text-muted-foreground">切换语境</span>
        </div>
        <div class="flex flex-col gap-0.5">
          <button
            v-for="l in lexicons"
            :key="l.id"
            class="flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl border px-2.5 py-2 text-left transition-colors"
            :class="
              currentLexiconId === l.id
                ? 'border-primary/30 bg-muted'
                : 'border-transparent bg-transparent hover:bg-muted/60'
            "
            type="button"
            @click="selectLexicon(l.id)"
          >
            <div class="flex min-w-0 flex-col gap-0.5">
              <div class="flex items-center gap-2">
                <span
                  class="inline-flex size-5 shrink-0 items-center justify-center rounded-md text-[11px] font-semibold"
                  :class="
                    currentLexiconId === l.id
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-muted text-foreground'
                  "
                >
                  {{ l.logo.seal }}
                </span>
                <span
                  class="text-xs"
                  :class="currentLexiconId === l.id ? 'font-semibold text-foreground' : 'font-medium text-foreground'"
                >
                  {{ l.name }}
                </span>
              </div>
              <span class="truncate text-[11px] text-muted-foreground">
                {{ l.dashboard.label }} · {{ l.publications.label }} · {{ l.users.label }} · {{ l.logs.label }}
              </span>
            </div>
            <Check v-if="currentLexiconId === l.id" class="size-3.5 shrink-0 text-primary" />
          </button>
        </div>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.popover-fade-enter-active,
.popover-fade-leave-active {
  transition:
    opacity var(--duration-fast) ease,
    transform var(--duration-fast) ease;
}

.popover-fade-enter-from,
.popover-fade-leave-to {
  opacity: 0;
  transform: translateY(-4px) scale(0.97);
}
</style>
