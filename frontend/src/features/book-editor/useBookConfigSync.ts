import { onBeforeUnmount, ref, watch, type ComputedRef, type Ref } from 'vue'
import { getPublicationBookConfig, savePublicationBookConfig } from '../../api/bookConfig'
import {
  type BookExportConfig,
  createDefaultBookExportConfig,
  normalizeBookExportConfig,
} from './bookConfig'

export function useBookConfigSync(options: {
  publicationId: ComputedRef<number>
  sampleId: ComputedRef<string | number | null>
}) {
  const bookConfig: Ref<BookExportConfig> = ref(createDefaultBookExportConfig())
  const configSaveState = ref<'idle' | 'saving' | 'saved' | 'error'>('idle')
  let configHydrating = false
  let configSaveTimer: ReturnType<typeof setTimeout> | null = null
  let pendingSavePayload: { pubId: number; snapshot: BookExportConfig } | null = null

  function updateBookConfig(next: BookExportConfig) {
    bookConfig.value = next
  }

  function updateLayout<K extends keyof BookExportConfig['layout']>(key: K, value: BookExportConfig['layout'][K]) {
    bookConfig.value = {
      ...bookConfig.value,
      layout: {
        ...bookConfig.value.layout,
        [key]: value,
      },
    }
  }

  function flushPendingConfigSave() {
    if (configSaveTimer) {
      clearTimeout(configSaveTimer)
      configSaveTimer = null
    }
    if (!pendingSavePayload) return
    const payload = pendingSavePayload
    pendingSavePayload = null
    Promise.resolve(savePublicationBookConfig(payload.pubId, payload.snapshot))
      .then(() => {
        configSaveState.value = 'saved'
      })
      .catch(() => {
        configSaveState.value = 'error'
      })
  }

  function scheduleConfigSave() {
    if (
      configHydrating ||
      options.sampleId.value ||
      !Number.isFinite(options.publicationId.value) ||
      options.publicationId.value <= 0
    ) {
      return
    }
    if (configSaveTimer) clearTimeout(configSaveTimer)
    configSaveState.value = 'saving'
    const targetPubId = options.publicationId.value
    const snapshot = JSON.parse(JSON.stringify(bookConfig.value)) as BookExportConfig
    pendingSavePayload = { pubId: targetPubId, snapshot }
    configSaveTimer = setTimeout(() => {
      flushPendingConfigSave()
    }, 400)
  }

  async function hydrateBookConfig(pubId: number) {
    if (options.sampleId.value || !Number.isFinite(pubId) || pubId <= 0) {
      configHydrating = true
      bookConfig.value = createDefaultBookExportConfig()
      configSaveState.value = 'idle'
      configHydrating = false
      return
    }
    configHydrating = true
    try {
      const loaded = await getPublicationBookConfig(pubId)
      if (loaded?.config) {
        bookConfig.value = normalizeBookExportConfig(loaded.config)
      }
      configSaveState.value = loaded?.hasSavedConfig ? 'saved' : 'idle'
    } catch {
      configSaveState.value = 'idle'
    } finally {
      configHydrating = false
    }
  }

  watch(
    bookConfig,
    () => {
      scheduleConfigSave()
    },
    { deep: true },
  )

  onBeforeUnmount(() => {
    flushPendingConfigSave()
  })

  return {
    bookConfig,
    configSaveState,
    updateBookConfig,
    updateLayout,
    flushPendingConfigSave,
    hydrateBookConfig,
  }
}
