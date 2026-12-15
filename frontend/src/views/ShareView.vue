<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue'
import { useRoute } from 'vue-router'
import { AlertTriangle, Clock, Link2Off, Loader2 } from 'lucide-vue-next'
import DarkModeToggle from '../components/DarkModeToggle.vue'
import { getSharePublication, getShareMeta, getSharePhotoUrl } from '../api/share'
import { getUserErrorMessage } from '../api/http'
import { usePublicationState } from '../composables/usePublicationState'
import BaseTag from '../components/BaseTag.vue'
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
  <div class="flex h-dvh w-screen flex-col overflow-hidden bg-background text-foreground">
    <!-- Loading -->
    <div v-if="loading" class="flex flex-1 flex-col items-center justify-center gap-3 text-sm text-muted-foreground">
      <Loader2 class="size-8 animate-spin text-primary" />
      <p class="m-0">正在加载族谱...</p>
    </div>

    <!-- Error -->
    <div v-else-if="error" class="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
      <div class="flex size-14 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <Link2Off v-if="errorCode === 404" class="size-6" />
        <Clock v-else-if="errorCode === 410" class="size-6" />
        <AlertTriangle v-else class="size-6 text-destructive" />
      </div>
      <h2 class="m-0 text-lg font-semibold text-foreground">
        {{ errorCode === 404 ? '链接无效' : errorCode === 410 ? '链接已失效' : '加载失败' }}
      </h2>
      <p class="m-0 max-w-sm text-sm text-muted-foreground">{{ error }}</p>
    </div>

    <!-- Content -->
    <template v-else>
      <header class="z-10 flex items-center justify-between gap-4 border-b border-border bg-card/95 px-4 py-3 backdrop-blur-md sm:px-6">
        <div class="min-w-0">
          <h1 class="m-0 truncate text-base font-semibold text-foreground sm:text-lg">
            {{ pub.publication.title || '未命名族谱' }}
          </h1>
          <p v-if="pub.publication.subtitle" class="m-0 mt-0.5 truncate text-xs text-muted-foreground">
            {{ pub.publication.subtitle }}
          </p>
          <div v-if="meta" class="mt-2 flex flex-wrap gap-1.5">
            <BaseTag v-if="pub.publication.info?.ancestralOrigin" size="sm" pill>
              {{ pub.publication.info.ancestralOrigin }}
            </BaseTag>
            <BaseTag v-if="pub.publication.info?.hallName" size="sm" pill>
              {{ pub.publication.info.hallName }}
            </BaseTag>
            <BaseTag v-if="pub.publication.info?.familyMotto" size="sm" pill>
              {{ pub.publication.info.familyMotto }}
            </BaseTag>
          </div>
        </div>
        <div class="shrink-0">
          <DarkModeToggle />
        </div>
      </header>

      <div class="relative flex-1 overflow-hidden">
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

      <footer class="border-t border-border bg-card/95 px-4 py-2 text-center text-xs text-muted-foreground">
        <span>{{ pub.totalPeople }} 人</span>
        <span v-if="meta?.expiresAt"> · 有效期至 {{ new Date(meta.expiresAt).toLocaleDateString() }}</span>
      </footer>
    </template>
  </div>
</template>
