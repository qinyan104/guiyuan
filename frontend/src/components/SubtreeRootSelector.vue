<script setup lang="ts">
import { computed, onMounted, ref, toRef } from 'vue'
import { useFocusTrap } from '../composables/useFocusTrap'
import { getPublication } from '../api/publication'
import { getUserErrorMessage } from '../api/http'
import { defaultSettings } from '../data/sampleFamily'
import { layoutPublication } from '../lib/layout'
import type { Person, PublicationData, PublicationSettings } from '../types/family'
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
    <div v-if="modelValue" class="selector-overlay" role="dialog" aria-modal="true" aria-label="选择对应人物" @click.self="onCancel">
      <div ref="dialogRef" class="selector-dialog" tabindex="-1">
        <header class="selector-header">
          <div class="header-main">
            <h3>选择对应人物</h3>
            <span v-if="publicationTitle" class="pub-title">{{ publicationTitle }}</span>
          </div>
          <p class="header-hint">
            请在目标族谱中选择与“{{ anchorPersonName || '当前人物' }}”对应的同一人物；确认后仅接入其配偶和后代。
          </p>
        </header>

        <main class="selector-content">
          <div v-if="loading" class="state-placeholder">
            <div class="spinner"></div>
            <p>正在加载族谱数据...</p>
          </div>
          <div v-else-if="error" class="state-placeholder error">
            <p>{{ error }}</p>
            <button class="retry-btn" @click="loadData">重试</button>
          </div>
          <div v-else-if="publicationData && previewLayout" class="canvas-container">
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

        <footer class="selector-footer">
          <div class="selection-status">
            <template v-if="selectionMessage">
              {{ selectionMessage }}
            </template>
            <template v-else-if="selectedPersonName">
              已选中：<span class="selected-name">{{ selectedPersonName }}</span>
            </template>
            <template v-else>
              未选择任何人物
            </template>
          </div>
          <div class="actions">
            <button class="action-btn cancel" @click="onCancel">取消</button>
            <button
              class="action-btn confirm"
              :disabled="!selectionValid"
              @click="onConfirm"
            >
              确认选择
            </button>
          </div>
        </footer>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.selector-overlay {
  position: fixed;
  inset: 0;
  z-index: var(--z-critical);
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--overlay-scrim);
  backdrop-filter: blur(var(--overlay-blur));
}

.selector-dialog {
  background: var(--bg-panel-strong, var(--color-neutral-1));
  width: 90vw;
  height: 90vh;
  border-radius: var(--radius-xl);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  box-shadow: var(--shadow-whisper);
  border: 1px solid var(--line-soft, var(--color-neutral-4));
}

.selector-header {
  padding: 20px 24px;
  background: var(--bg-panel, var(--color-neutral-1));
  border-bottom: 1px solid var(--line-soft, var(--color-neutral-2));
}

.header-main {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 4px;
}

.header-main h3 {
  margin: 0;
  font-size: 17.5px;
  color: var(--text-main, var(--color-neutral-9));
}

.pub-title {
  font-size: 12.6px;
  color: var(--text-soft, var(--color-neutral-6));
  background: var(--bg-paper, var(--color-neutral-2));
  padding: 2px 8px;
  border-radius: var(--radius-sm);
}

.header-hint {
  margin: 0;
  font-size: 11.9px;
  color: var(--text-sub, var(--color-neutral-7));
}

.selector-content {
  flex: 1;
  position: relative;
  overflow: hidden;
  background: var(--bg-shell, var(--color-neutral-1));
}

.state-placeholder {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  color: var(--text-soft, var(--color-neutral-6));
}

.spinner {
  width: 40px;
  height: 40px;
  border: 3px solid var(--line-soft, var(--color-neutral-2));
  border-top: 3px solid var(--accent-signal, var(--color-accent));
  border-radius: 50%;
  animation: spin 1s linear infinite;
  margin-bottom: 12px;
}

@keyframes spin {
  0% { transform: rotate(0deg); }
  100% { transform: rotate(360deg); }
}

.canvas-container {
  width: 100%;
  height: 100%;
}

.selector-footer {
  padding: 16px 24px;
  background: var(--bg-panel, var(--color-neutral-1));
  border-top: 1px solid var(--line-soft, var(--color-neutral-2));
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.selection-status {
  font-size: 13.3px;
  color: var(--text-sub, var(--color-neutral-7));
}

.selected-name {
  color: var(--accent-signal, var(--color-accent));
  font-weight: 500;
}

.actions {
  display: flex;
  gap: 12px;
}

.action-btn {
  padding: 10px 24px;
  border-radius: var(--radius-md);
  font-weight: 500;
  cursor: pointer;
  transition: all var(--duration-normal);
  border: 1px solid var(--line-soft, transparent);
}

.action-btn.cancel {
  background: var(--bg-paper, var(--color-neutral-2));
  color: var(--text-main, var(--color-neutral-7));
}

.action-btn.cancel:hover {
  background: var(--bg-panel, var(--color-neutral-2));
}

.action-btn.confirm {
  background: var(--btn-primary-bg, var(--color-accent));
  color: var(--btn-primary-color, var(--color-text-on-accent));
}

.action-btn.confirm:hover:not(:disabled) {
  opacity: 0.9;
}

.action-btn.confirm:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.retry-btn {
  margin-top: 12px;
  padding: 6px 16px;
  background: var(--accent-signal, var(--color-accent));
  color: var(--color-text-on-accent);
  border: none;
  border-radius: var(--radius-sm);
  cursor: pointer;
}
</style>


