import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { listPublications, type PublicationSummary } from '../api/publication'

const ACTIVE_PUB_STORAGE_KEY = 'guiyuan:active-publication-id'

function readStoredPublicationId(): number | null {
  try {
    const raw = localStorage.getItem(ACTIVE_PUB_STORAGE_KEY)
    if (!raw) return null
    const parsed = Number(raw)
    return Number.isInteger(parsed) && parsed > 0 ? parsed : null
  } catch {
    return null
  }
}

function writeStoredPublicationId(id: number | null) {
  try {
    if (id === null) {
      localStorage.removeItem(ACTIVE_PUB_STORAGE_KEY)
    } else {
      localStorage.setItem(ACTIVE_PUB_STORAGE_KEY, String(id))
    }
  } catch {
    /* ignore storage errors */
  }
}

export const useActivePublicationStore = defineStore('activePublication', () => {
  const publications = ref<PublicationSummary[]>([])
  const activePublicationId = ref<number | null>(readStoredPublicationId())
  const loading = ref(false)
  const loaded = ref(false)

  let pendingLoad: Promise<PublicationSummary[]> | null = null

  const activePublication = computed<PublicationSummary | null>(() => {
    if (publications.value.length === 0) return null
    if (activePublicationId.value !== null) {
      const matched = publications.value.find(pub => pub.id === activePublicationId.value)
      if (matched) return matched
    }
    return publications.value[0] ?? null
  })

  function setActivePublication(id: number | null) {
    activePublicationId.value = id
    writeStoredPublicationId(id)
  }

  function syncPublications(list: PublicationSummary[]) {
    publications.value = Array.isArray(list) ? list : []
    loaded.value = true

    if (publications.value.length === 0) {
      setActivePublication(null)
      return
    }

    const currentStillExists =
      activePublicationId.value !== null && publications.value.some(pub => pub.id === activePublicationId.value)

    if (!currentStillExists) {
      setActivePublication(publications.value[0].id)
    }
  }

  async function loadPublications(force = false): Promise<PublicationSummary[]> {
    if (loaded.value && !force) return publications.value
    if (pendingLoad) return pendingLoad

    loading.value = true
    pendingLoad = listPublications()
      .then(list => {
        syncPublications(list)
        return publications.value
      })
      .catch(() => publications.value)
      .finally(() => {
        loading.value = false
        pendingLoad = null
      })

    return pendingLoad
  }

  function reset() {
    publications.value = []
    loaded.value = false
    loading.value = false
    pendingLoad = null
  }

  return {
    publications,
    activePublicationId,
    activePublication,
    loading,
    loaded,
    setActivePublication,
    syncPublications,
    loadPublications,
    reset,
  }
})
