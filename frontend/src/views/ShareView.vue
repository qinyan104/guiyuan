<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import DarkModeToggle from '../components/DarkModeToggle.vue'
import { useRoute } from 'vue-router'
import { getSharePublication, getShareMeta, getSharePhotoUrl } from '../api/share'
import { getUserErrorMessage } from '../api/http'
import { usePublicationState } from '../composables/usePublicationState'
import PublicationCanvas from '../components/PublicationCanvas.vue'
import type { PublicationData, PublicationSettings } from '../types/family'

const route = useRoute()
const token = computed(() => route.params.token as string)

const loading = ref(true)
const error = ref<string | null>(null)
const errorCode = ref<number | null>(null)
const meta = ref<{ title?: string; subtitle?: string; expiresAt?: string; allowExport?: boolean } | null>(null)

const DEFAULT_SETTINGS: PublicationSettings = {
  paper: 'A3',
  layoutMode: 'modern',
  cardWidth: 160,
  cardRadius: 24,
  cardShadowOpacity: 18,
  cardBackgroundColor: '#F3F1EB',
  generationGap: 100,
  siblingGap: 40,
  partnerGap: 20,
  fontScale: 1,
  compactNameSize: 22,
  compactNameColor: '#1D1D1F',
  compactLineColor: '#B5A99A',
  zoom: 1,
  showCard: true,
  showBirth: true,
  showDeath: true,
  showAge: true,
  showNote: true,
  showStatus: true,
  showLineage: true,
  showPhoto: true,
  paddingX: 40,
  paddingY: 40,
}

const EMPTY_PUBLICATION: PublicationData = {
  title: '',
  subtitle: '',
  focusFamilyId: '',
  people: {},
  families: {},
}

const pub = usePublicationState(EMPTY_PUBLICATION, DEFAULT_SETTINGS)
const layout = computed(() => pub.layout.value)
const panX = ref(0)
const panY = ref(0)

let loadGeneration = 0

async function load() {
  const myGeneration = ++loadGeneration
  loading.value = true
  error.value = null
  errorCode.value = null
  try {
    const currentToken = token.value
    const [data, metaData] = await Promise.all([getSharePublication(currentToken), getShareMeta(currentToken)])
    if (myGeneration !== loadGeneration) return
    meta.value = metaData
    const publicationData = data.publication as PublicationData
    const settingsData = { ...DEFAULT_SETTINGS, ...(data.settings || {}) } as PublicationSettings

    // Rewrite photo URLs to use share proxy
    for (const person of Object.values(publicationData.people ?? {})) {
      if (person.avatarUrl && person.avatarUrl.startsWith('/api/photos/')) {
        const photoId = person.avatarUrl.split('/').pop()
        if (photoId) {
          person.avatarUrl = getSharePhotoUrl(currentToken, Number(photoId))
        }
      }
    }

    pub.replaceReactiveObject(pub.publication, publicationData)
    pub.replaceReactiveObject(pub.settings, settingsData)
    pub.selectedPersonId.value = pub.getDefaultSelectedPersonId(publicationData)
  } catch (err: unknown) {
    if (myGeneration !== loadGeneration) return
    const status =
      typeof err === 'object' && err !== null && 'response' in err
        ? (err as { response?: { status?: number } }).response?.status
        : undefined
    errorCode.value = status ?? null
    if (status === 404) {
      error.value = '分享链接不存在或已失效。'
    } else if (status === 410) {
      error.value = '分享链接已过期或已被撤销。'
    } else {
      error.value = getUserErrorMessage(err, '加载失败，请稍后重试。')
    }
  } finally {
    if (myGeneration === loadGeneration) {
      loading.value = false
    }
  }
}

onMounted(load)
watch(token, load)

function handleSelectPerson(personId: string) {
  pub.selectedPersonId.value = personId
}
</script>

<template>
  <div class="share-view">
    <!-- Loading -->
    <div v-if="loading" class="share-overlay">
      <div class="spinner"></div>
      <p>正在加载族谱...</p>
    </div>

    <!-- Error -->
    <div v-else-if="error" class="share-overlay share-error">
      <div class="error-icon">
        <template v-if="errorCode === 404">🔗</template>
        <template v-else-if="errorCode === 410">⏰</template>
        <template v-else>⚠️</template>
      </div>
      <h2>{{ errorCode === 404 ? '链接无效' : errorCode === 410 ? '链接已失效' : '加载失败' }}</h2>
      <p>{{ error }}</p>
    </div>

    <!-- Content -->
    <template v-else>
      <header class="share-header">
        <div class="share-header-content">
          <h1>{{ pub.publication.title || '未命名族谱' }}</h1>
          <p v-if="pub.publication.subtitle" class="subtitle">{{ pub.publication.subtitle }}</p>
          <div v-if="meta" class="meta-tags">
            <span v-if="pub.publication.info?.ancestralOrigin" class="tag">{{ pub.publication.info.ancestralOrigin }}</span>
            <span v-if="pub.publication.info?.hallName" class="tag">{{ pub.publication.info.hallName }}</span>
            <span v-if="pub.publication.info?.familyMotto" class="tag">{{ pub.publication.info.familyMotto }}</span>
          </div>
        </div>
        <div class="share-header-actions">
          <DarkModeToggle />
        </div>
      </header>

      <div class="share-canvas-wrapper">
        <PublicationCanvas
          :publication="pub.publication"
          :settings="pub.settings"
          :layout="layout"
          :selectedPersonId="pub.selectedPersonId.value"
          :panX="panX"
          :panY="panY"
          @select-person="handleSelectPerson"
          @update:pan-x="panX = $event"
          @update:pan-y="panY = $event"
        />
      </div>

      <footer class="share-footer">
        <span>{{ pub.totalPeople }} 人</span>
        <span v-if="meta?.expiresAt">· 有效期至 {{ new Date(meta.expiresAt).toLocaleDateString() }}</span>
      </footer>
    </template>
  </div>
</template>

<style scoped>
.share-view {
  width: 100vw;
  height: 100vh;
  display: flex;
  flex-direction: column;
  background: var(--canvas-bg, var(--color-neutral-1));
  overflow: hidden;
}

.share-overlay {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 16px;
  color: var(--text-secondary, var(--color-neutral-7));
}

.spinner {
  width: 32px;
  height: 32px;
  border: 3px solid var(--color-neutral-4);
  border-top-color: var(--color-accent);
  border-radius: 50%;
  animation: spin 0.8s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

.share-error {
  text-align: center;
}

.error-icon {
  font-size: var(--text-display-48);
  line-height: 1;
}

.share-error h2 {
  margin: 0;
  font-size: 17.5px;
  color: var(--text-primary, var(--color-neutral-9));
}

.share-error p {
  margin: 0;
  color: var(--text-secondary, var(--color-neutral-7));
}

.share-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px 24px;
  background: var(--color-panel-glass-bg);
  backdrop-filter: blur(12px);
  border-bottom: 1px solid var(--color-neutral-4);
  z-index: 10;
}

.share-header-content h1 {
  margin: 0;
  font-size: 17.5px;
  font-weight: 500;
  color: var(--text-primary, var(--color-neutral-9));
}

.share-header-content .subtitle {
  margin: 4px 0 0;
  font-size: 12.25px;
  color: var(--text-secondary, var(--color-neutral-7));
}

.meta-tags {
  display: flex;
  gap: 8px;
  margin-top: 8px;
  flex-wrap: wrap;
}

.tag {
  padding: 2px 10px;
  font-size: 10.5px;
  background: var(--color-neutral-3);
  border-radius: var(--radius-lg);
  color: var(--text-secondary, var(--color-neutral-7));
}

.share-canvas-wrapper {
  flex: 1;
  position: relative;
  overflow: hidden;
}

.share-footer {
  padding: 8px 24px;
  text-align: center;
  font-size: 10.5px;
  color: var(--color-neutral-6);
  background: var(--color-panel-glass-bg);
  border-top: 1px solid var(--color-neutral-4);
}

@media (max-width: 640px) {
  .share-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
    padding: 12px 16px;
  }

  .share-header-content h1 {
    font-size: var(--text-copy-14);
  }

  .share-header-content .subtitle {
    font-size: 11.2px;
  }

  .meta-tags {
    gap: 4px;
  }

  .tag {
    padding: 2px 8px;
    font-size: 9.8px;
  }

  .share-footer {
    padding: 8px 16px;
    font-size: 10.08px;
  }

  .share-overlay {
    gap: 12px;
    padding: 20px;
  }

  .spinner {
    width: 28px;
    height: 28px;
  }

  .share-error h2 {
    font-size: 15.4px;
  }

  .share-error p {
    font-size: 12.6px;
  }

  .error-icon {
    font-size: 40px;
  }
}
</style>

