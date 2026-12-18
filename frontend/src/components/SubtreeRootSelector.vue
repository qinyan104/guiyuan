<script setup lang="ts">
import { computed, onMounted, ref, toRef } from 'vue'
import { Loader2, X } from 'lucide-vue-next'
import { useFocusTrap } from '../composables/useFocusTrap'
import { getPublication } from '../api/publication'
import { getUserErrorMessage } from '../api/http'
import { defaultSettings } from '../data/sampleFamily'
import { layoutPublication } from '../lib/layout'
import type { Person, PublicationData, PublicationSettings } from '../types/family'
import BaseButton from './BaseButton.vue'
import BaseTag from './BaseTag.vue'
import PublicationCanvas from './PublicationCanvas.vue'

const props = defineProps<{
  modelValue: boolean
  publicationId: number
  publicationTitle?: string
  anchorPersonName?: string
}>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  selected: [personDbId: number, personName: string]
  cancel: []
}>()

const loading = ref(true)
const error = ref<string | null>(null)
const publicationData = ref<PublicationData | null>(null)
const previewSettings = ref<PublicationSettings>(structuredClone(defaultSettings))
const selectedPersonId = ref<string | null>(null)
const selectedPersonName = ref<string | null>(null)
const selectionMessage = ref('')
type PublicationPersonWithDbId = Person & { dbId?: number }

const selectedPersonIdForCanvas = computed(() => selectedPersonId.value || '')
const selectionValid = computed(() => Boolean(selectedPersonId.value && !selectionMessage.value))
const previewLayout = computed(() => {
  if (!publicationData.value) return null
  return layoutPublication(publicationData.value, previewSettings.value)
})

function onSelectPerson(personId: string) {
  if (personId.startsWith('branch_')) {
    selectionMessage.value = '挂载进目标谱的外部分支人物不能作为合并锚点'
    return
  }
  selectionMessage.value = ''
  selectedPersonId.value = personId
  if (publicationData.value) {
    const person = publicationData.value.people[personId]
    if (person) {
      selectedPersonName.value = person.name
      if (props.anchorPersonName?.trim() && person.name.trim() !== props.anchorPersonName.trim()) {
        selectionMessage.value = `姓名不一致：主谱“${props.anchorPersonName}”，目标谱“${person.name}”`
      }
    }
  }
}

async function loadData() {
  loading.value = true
  error.value = null
  try {
    const result = await getPublication(props.publicationId)
    publicationData.value = result.publication
    previewSettings.value = structuredClone(result.settings)
  } catch (e: unknown) {
    error.value = getUserErrorMessage(e, '加载族谱失败')
  } finally {
    loading.value = false
  }
}

function onConfirm() {
  if (selectionValid.value && selectedPersonId.value && publicationData.value) {
    const person = publicationData.value.people[selectedPersonId.value] as PublicationPersonWithDbId
    const dbId = person.dbId
    if (dbId) {
      emit('selected', dbId, person.name)
      emit('update:modelValue', false)
    } else {
      console.error('Missing dbId for person', selectedPersonId.value)
    }
  }
}

function onCancel() {
  emit('cancel')
  emit('update:modelValue', false)
}

const dialogRef = ref<HTMLElement | null>(null)
const visibleRef = toRef(props, 'modelValue')
useFocusTrap(dialogRef, visibleRef, onCancel)

onMounted(() => {
  if (props.modelValue) {
    loadData()
  }
})
</script>

<template>
  <Teleport to="body">
    <div
      v-if="modelValue"
      class="fixed inset-0 z-[1200] flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="选择对应人物"
      @click.self="onCancel"
    >
      <div
        ref="dialogRef"
        class="flex h-[90vh] w-[90vw] flex-col overflow-hidden rounded-xl border border-border bg-card shadow-2xl outline-none"
        tabindex="-1"
      >
        <header class="flex items-start justify-between gap-4 border-b border-border px-6 py-4">
          <div class="flex flex-col gap-1">
            <div class="flex items-center gap-2.5">
              <h3 class="m-0 text-base font-semibold text-foreground">选择对应人物</h3>
              <BaseTag v-if="publicationTitle" size="sm" outlined>{{ publicationTitle }}</BaseTag>
            </div>
            <p class="m-0 text-xs text-muted-foreground">
              请在目标族谱中选择与“{{ anchorPersonName || '当前人物' }}”对应的同一人物；确认后仅接入其配偶和后代。
            </p>
          </div>
          <button
            class="inline-flex size-8 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            type="button"
            aria-label="关闭"
            @click="onCancel"
          >
            <X class="size-4" />
          </button>
        </header>

        <main class="relative flex-1 overflow-hidden bg-background">
          <div v-if="loading" class="absolute inset-0 flex flex-col items-center justify-center gap-3 text-muted-foreground">
            <Loader2 class="size-8 animate-spin text-primary" />
            <p class="m-0 text-sm">正在加载族谱数据...</p>
          </div>
          <div v-else-if="error" class="absolute inset-0 flex flex-col items-center justify-center gap-3 text-destructive">
            <p class="m-0 text-sm">{{ error }}</p>
            <BaseButton variant="primary" size="sm" @click="loadData">重试</BaseButton>
          </div>
          <div v-else-if="publicationData && previewLayout" class="h-full w-full">
            <PublicationCanvas
              :publication="publicationData"
              :settings="previewSettings"
              :layout="previewLayout"
              :selectedPersonId="selectedPersonIdForCanvas"
              :panX="0"
              :panY="0"
              @select-person="onSelectPerson"
            />
          </div>
        </main>

        <footer class="flex items-center justify-between gap-4 border-t border-border bg-card px-6 py-3.5">
          <div class="text-sm text-muted-foreground">
            <span v-if="selectionMessage" class="text-destructive">{{ selectionMessage }}</span>
            <template v-else-if="selectedPersonName">
              已选中：<span class="font-semibold text-foreground">{{ selectedPersonName }}</span>
            </template>
            <template v-else>
              未选择任何人物
            </template>
          </div>
          <div class="flex items-center gap-2.5">
            <BaseButton variant="secondary" @click="onCancel">取消</BaseButton>
            <BaseButton variant="primary" :disabled="!selectionValid" @click="onConfirm">
              确认选择
            </BaseButton>
          </div>
        </footer>
      </div>
    </div>
  </Teleport>
</template>
