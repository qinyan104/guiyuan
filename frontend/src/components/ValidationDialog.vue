<script setup lang="ts">
import { ref, toRef } from 'vue'
import { X } from 'lucide-vue-next'

import { useFocusTrap } from '../composables/useFocusTrap'
import ValidationPanel from '../features/validation/ValidationPanel.vue'

const props = defineProps<{
  open: boolean
  pubId: number | null
}>()

const emit = defineEmits<{
  (event: 'close'): void
  (event: 'locate-person', personId: string): void
}>()

const dialogRef = ref<HTMLElement | null>(null)
const openRef = toRef(props, 'open')

function closeDialog() {
  emit('close')
}

function handleLocatePerson(personId: string) {
  closeDialog()
  emit('locate-person', personId)
}

useFocusTrap(dialogRef, openRef, closeDialog)
</script>

<template>
  <Teleport to="body">
    <Transition name="validation-dialog">
      <div
        v-if="open"
        class="validation-dialog-overlay fixed inset-0 z-[1000] grid place-items-center bg-foreground/20 p-3 backdrop-blur-xs sm:p-6"
        @click.self="closeDialog"
      >
        <section
          ref="dialogRef"
          class="validation-dialog-window flex max-h-[min(720px,calc(100dvh-32px))] w-[min(640px,calc(100vw-24px))] flex-col overflow-hidden rounded-xl border border-border/80 bg-card text-card-foreground shadow-xl outline-none"
          role="dialog"
          aria-modal="true"
          aria-labelledby="validation-dialog-title"
          tabindex="-1"
          @click.stop
          @mousedown.stop
        >
          <div class="flex shrink-0 items-center justify-between gap-4 border-b border-border/60 px-5 py-4">
            <div class="flex flex-col gap-0.5">
              <h2 id="validation-dialog-title" class="m-0 text-base font-semibold leading-snug tracking-tight text-foreground">
                数据质量校验
              </h2>
              <p class="m-0 text-xs text-muted-foreground">
                排查世系断层、生卒逻辑冲突或重名问题
              </p>
            </div>
            <button
              class="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              type="button"
              aria-label="关闭"
              @click="closeDialog"
            >
              <X class="size-4" />
            </button>
          </div>
          <div class="min-h-0 overflow-y-auto p-5">
            <ValidationPanel :pubId="pubId" @locate-person="handleLocatePerson" />
          </div>
        </section>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.validation-dialog-enter-active,
.validation-dialog-leave-active {
  transition: opacity var(--duration-fast) ease;
}

.validation-dialog-enter-from,
.validation-dialog-leave-to {
  opacity: 0;
}
</style>
