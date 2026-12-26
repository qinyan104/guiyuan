<script setup lang="ts">
import {
  ArrowUpRight,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Eye,
  EyeOff,
  ImagePlus,
  LayoutGrid,
  Loader2,
  MapPin,
  Pencil,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-vue-next'
import { computed, inject, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import {
  addFamilyPhotoTag,
  deleteFamilyPhoto,
  deleteFamilyPhotoTag,
  fetchFamilyPhotoBlobUrl,
  listFamilyPhotos,
  updateFamilyPhoto,
  uploadFamilyPhoto,
  type FamilyPhotoItem,
  type FamilyPhotoTagItem,
} from '../api/gallery'
import { getUserErrorMessage } from '../api/http'
import AppSelect from '../components/AppSelect.vue'
import BaseButton from '../components/BaseButton.vue'
import BaseDialog from '../components/BaseDialog.vue'
import BaseEmptyState from '../components/BaseEmptyState.vue'
import ConfirmDialog from '../components/ConfirmDialog.vue'
import FeedbackStrip from '../components/FeedbackStrip.vue'
import { useFeedback } from '../composables/useFeedback'
import { computeGenerationMap } from '../lib/generationMap'
import { PUBLICATION_CONTEXT_KEY, type Person } from '../types/family'

const props = defineProps<{ publicationId: number }>()

const router = useRouter()
const context = inject(PUBLICATION_CONTEXT_KEY)!
const feedback = useFeedback()

const isReadOnly = computed(() => context.isReadOnly.value)
const pubData = computed(() => context.pub.publication)

const loading = ref(true)
const photos = ref<FamilyPhotoItem[]>([])
const blobUrls = ref<Record<number, string>>({})
const searchQuery = ref('')
const viewMode = ref<'grid' | 'timeline'>('grid')

// ─── 世代索引 & 自动计算拍摄时龄 ─────────────────────────────
const generationMap = computed<Map<string, number>>(() => computeGenerationMap(pubData.value))

const allPeopleOptions = computed(() => {
  return Object.values(pubData.value.people)
    .sort((a, b) => {
      const genA = generationMap.value.get(a.id) ?? 9999
      const genB = generationMap.value.get(b.id) ?? 9999
      if (genA !== genB) return genA - genB
      return (a.name || '').localeCompare(b.name || '', 'zh-CN')
    })
    .slice(0, 500)
    .map(p => {
      const gen = generationMap.value.get(p.id)
      return {
        value: p.id,
        label: gen ? `${p.name || '未命名'} · 第 ${gen} 世` : p.name || '未命名',
      }
    })
})

function extractBirthYear(person: Person | undefined): number | null {
  if (!person) return null
  if (typeof person.birthYear === 'number' && person.birthYear > 0) return person.birthYear
  const match = person.birth?.match(/(\d{4})/)
  return match ? Number(match[1]) : null
}

function getAgeAtPhoto(personId: string, takenYear: number | null): string | null {
  if (!takenYear) return null
  const person = pubData.value.people[personId]
  const birthYear = extractBirthYear(person)
  if (!birthYear) return null
  const age = takenYear - birthYear
  if (age < 0 || age > 130) return null
  return `时年 ${age} 岁`
}

// ─── 加载照片与鉴权图片缓存 ──────────────────────────────────
let isUnmounted = false
let galleryLoadGeneration = 0

function revokeAllBlobUrls() {
  for (const url of Object.values(blobUrls.value)) {
    URL.revokeObjectURL(url)
  }
  blobUrls.value = {}
}

async function ensureBlobUrl(photo: FamilyPhotoItem, generation = galleryLoadGeneration) {
  if (blobUrls.value[photo.id]) return
  try {
    const objectUrl = await fetchFamilyPhotoBlobUrl(photo.imageUrl)
    if (isUnmounted || generation !== galleryLoadGeneration) {
      URL.revokeObjectURL(objectUrl)
      return
    }
    blobUrls.value = { ...blobUrls.value, [photo.id]: objectUrl }
  } catch {
    /* ignore broken image */
  }
}

async function loadGallery() {
  const myGeneration = ++galleryLoadGeneration
  loading.value = true
  try {
    const pubId = context.serverPublicationId.value || props.publicationId
    const items = await listFamilyPhotos(pubId)
    if (isUnmounted || myGeneration !== galleryLoadGeneration) return
    photos.value = items
    void Promise.all(items.map(photo => ensureBlobUrl(photo, myGeneration)))
  } catch (err: unknown) {
    if (isUnmounted || myGeneration !== galleryLoadGeneration) return
    feedback.setError('加载家族相册失败：' + getUserErrorMessage(err, '未知错误'))
    photos.value = []
  } finally {
    if (!isUnmounted && myGeneration === galleryLoadGeneration) {
      loading.value = false
    }
  }
}

watch(
  () => props.publicationId,
  () => {
    activePhotoId.value = null
    revokeAllBlobUrls()
    void loadGallery()
  },
)

onMounted(loadGallery)
onBeforeUnmount(() => {
  isUnmounted = true
  galleryLoadGeneration += 1
  revokeAllBlobUrls()
  if (uploadPreviewUrl.value) {
    URL.revokeObjectURL(uploadPreviewUrl.value)
  }
})

// ─── 筛选与年代轴分组 ────────────────────────────────────────
const filteredPhotos = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  if (!q) return photos.value
  return photos.value.filter(photo => {
    const haystack = [
      photo.title,
      photo.location,
      photo.story,
      photo.takenDate,
      photo.takenYear ? String(photo.takenYear) : '',
      ...photo.tags.map(t => t.personName),
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()
    return haystack.includes(q)
  })
})

const decadeGroups = computed(() => {
  const groups = new Map<string, FamilyPhotoItem[]>()
  for (const photo of filteredPhotos.value) {
    const label = photo.takenYear ? `${Math.floor(photo.takenYear / 10) * 10} 年代` : '未标年代'
    const bucket = groups.get(label)
    if (bucket) bucket.push(photo)
    else groups.set(label, [photo])
  }
  return Array.from(groups.entries()).map(([label, items]) => ({ label, items }))
})

// ─── 上传照片弹窗 ────────────────────────────────────────────
const showUploadDialog = ref(false)
const uploading = ref(false)
const uploadFile = ref<File | null>(null)
const uploadPreviewUrl = ref('')
const uploadForm = ref({
  title: '',
  takenYear: '',
  takenDate: '',
  location: '',
  story: '',
})

function resetUploadForm() {
  if (uploadPreviewUrl.value) {
    URL.revokeObjectURL(uploadPreviewUrl.value)
    uploadPreviewUrl.value = ''
  }
  uploadFile.value = null
  uploadForm.value = { title: '', takenYear: '', takenDate: '', location: '', story: '' }
}

function handleFileSelect(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  if (!file.type.startsWith('image/')) {
    feedback.setError('请选择图片文件（JPG / PNG / GIF / WebP）')
    return
  }
  if (file.size > 10 * 1024 * 1024) {
    feedback.setError('图片大小不能超过 10MB')
    return
  }
  if (uploadPreviewUrl.value) URL.revokeObjectURL(uploadPreviewUrl.value)
  uploadFile.value = file
  uploadPreviewUrl.value = URL.createObjectURL(file)
}

async function handleUploadSubmit() {
  if (!uploadFile.value || uploading.value) return
  uploading.value = true
  try {
    const pubId = context.serverPublicationId.value || props.publicationId
    const yearNum = uploadForm.value.takenYear.trim() ? Number(uploadForm.value.takenYear.trim()) : null
    const created = await uploadFamilyPhoto(pubId, {
      file: uploadFile.value,
      title: uploadForm.value.title,
      takenYear: yearNum && Number.isInteger(yearNum) ? yearNum : null,
      takenDate: uploadForm.value.takenDate,
      location: uploadForm.value.location,
      story: uploadForm.value.story,
    })
    photos.value = [created, ...photos.value]
    void ensureBlobUrl(created)
    showUploadDialog.value = false
    resetUploadForm()
    feedback.setStatus('照片已收录进家族相册')
  } catch (err: unknown) {
    feedback.setError('上传失败：' + getUserErrorMessage(err, '未知错误'))
  } finally {
    uploading.value = false
  }
}

// ─── 沉浸式「左图右档案」灯箱 ────────────────────────────────
const activePhotoId = ref<number | null>(null)
const activePhoto = computed(() => photos.value.find(p => p.id === activePhotoId.value) ?? null)
const activeIndex = computed(() => filteredPhotos.value.findIndex(p => p.id === activePhotoId.value))

const showTagsOnImage = ref(true)
const hoveredTagId = ref<number | null>(null)
const taggingMode = ref(false)
const pendingSpot = ref<{ posX: number; posY: number } | null>(null)
const pendingPersonId = ref('')
const savingTag = ref(false)

const editingMeta = ref(false)
const savingMeta = ref(false)
const metaDraft = ref({
  title: '',
  takenYear: '',
  takenDate: '',
  location: '',
  story: '',
})

const deleteConfirmOpen = ref(false)
const deletingPhoto = ref(false)

function openLightbox(photo: FamilyPhotoItem) {
  activePhotoId.value = photo.id
  taggingMode.value = false
  pendingSpot.value = null
  editingMeta.value = false
  hoveredTagId.value = null
}

function closeLightbox() {
  activePhotoId.value = null
  taggingMode.value = false
  pendingSpot.value = null
  editingMeta.value = false
}

function navigateLightbox(delta: number) {
  if (activeIndex.value < 0 || filteredPhotos.value.length <= 1) return
  const nextIndex = (activeIndex.value + delta + filteredPhotos.value.length) % filteredPhotos.value.length
  const nextPhoto = filteredPhotos.value[nextIndex]
  if (nextPhoto) openLightbox(nextPhoto)
}

function startEditMeta() {
  if (!activePhoto.value || isReadOnly.value) return
  metaDraft.value = {
    title: activePhoto.value.title || '',
    takenYear: activePhoto.value.takenYear ? String(activePhoto.value.takenYear) : '',
    takenDate: activePhoto.value.takenDate || '',
    location: activePhoto.value.location || '',
    story: activePhoto.value.story || '',
  }
  editingMeta.value = true
}

async function saveMeta() {
  if (!activePhoto.value || savingMeta.value) return
  savingMeta.value = true
  try {
    const pubId = context.serverPublicationId.value || props.publicationId
    const yearNum = metaDraft.value.takenYear.trim() ? Number(metaDraft.value.takenYear.trim()) : null
    const updated = await updateFamilyPhoto(pubId, activePhoto.value.id, {
      title: metaDraft.value.title,
      takenYear: yearNum && Number.isInteger(yearNum) ? yearNum : null,
      takenDate: metaDraft.value.takenDate,
      location: metaDraft.value.location,
      story: metaDraft.value.story,
    })
    photos.value = photos.value.map(p => (p.id === updated.id ? updated : p))
    editingMeta.value = false
    feedback.setStatus('照片档案已更新')
  } catch (err: unknown) {
    feedback.setError('保存失败：' + getUserErrorMessage(err, '未知错误'))
  } finally {
    savingMeta.value = false
  }
}

async function confirmDeletePhoto() {
  if (!activePhoto.value || deletingPhoto.value) return
  deletingPhoto.value = true
  const targetId = activePhoto.value.id
  try {
    const pubId = context.serverPublicationId.value || props.publicationId
    await deleteFamilyPhoto(pubId, targetId)
    photos.value = photos.value.filter(p => p.id !== targetId)
    if (blobUrls.value[targetId]) {
      URL.revokeObjectURL(blobUrls.value[targetId])
      const next = { ...blobUrls.value }
      delete next[targetId]
      blobUrls.value = next
    }
    deleteConfirmOpen.value = false
    closeLightbox()
    feedback.setStatus('照片已删除')
  } catch (err: unknown) {
    feedback.setError('删除失败：' + getUserErrorMessage(err, '未知错误'))
  } finally {
    deletingPhoto.value = false
  }
}

function handleImageClick(event: MouseEvent) {
  if (!taggingMode.value || isReadOnly.value) return
  const target = event.currentTarget as HTMLElement | null
  if (!target) return
  const rect = target.getBoundingClientRect()
  if (rect.width <= 0 || rect.height <= 0) return
  const posX = Math.min(100, Math.max(0, Math.round(((event.clientX - rect.left) / rect.width) * 1000) / 10))
  const posY = Math.min(100, Math.max(0, Math.round(((event.clientY - rect.top) / rect.height) * 1000) / 10))
  pendingSpot.value = { posX, posY }
  pendingPersonId.value = allPeopleOptions.value[0]?.value ?? ''
}

async function confirmAddTag() {
  if (!activePhoto.value || !pendingSpot.value || !pendingPersonId.value || savingTag.value) return
  const person = pubData.value.people[pendingPersonId.value]
  if (!person) return
  savingTag.value = true
  try {
    const pubId = context.serverPublicationId.value || props.publicationId
    const createdTag = await addFamilyPhotoTag(pubId, activePhoto.value.id, {
      personId: person.id,
      personName: person.name || '未命名',
      posX: pendingSpot.value.posX,
      posY: pendingSpot.value.posY,
    })
    photos.value = photos.value.map(p => (p.id === activePhoto.value?.id ? { ...p, tags: [...p.tags, createdTag] } : p))
    pendingSpot.value = null
    showTagsOnImage.value = true
    feedback.setStatus(`已标注「${person.name}」`)
  } catch (err: unknown) {
    feedback.setError('标注失败：' + getUserErrorMessage(err, '未知错误'))
  } finally {
    savingTag.value = false
  }
}

async function handleRemoveTag(tag: FamilyPhotoTagItem) {
  if (!activePhoto.value || isReadOnly.value) return
  try {
    const pubId = context.serverPublicationId.value || props.publicationId
    await deleteFamilyPhotoTag(pubId, activePhoto.value.id, tag.id)
    photos.value = photos.value.map(p =>
      p.id === activePhoto.value?.id ? { ...p, tags: p.tags.filter(t => t.id !== tag.id) } : p,
    )
  } catch (err: unknown) {
    feedback.setError('移除标注失败：' + getUserErrorMessage(err, '未知错误'))
  }
}

function goCanvasPerson(personId: string) {
  closeLightbox()
  router.push({
    name: 'workbench',
    params: { id: props.publicationId },
    query: { personId },
  })
}

watch(showUploadDialog, open => {
  if (!open) resetUploadForm()
})
</script>

<template>
  <div class="flex flex-col gap-5 pb-12" data-testid="gallery-view">
    <FeedbackStrip
      :statusMessage="feedback.statusMessage.value"
      :errorMessage="feedback.errorMessage.value"
      @dismiss="feedback.dismiss"
    />

    <!-- 顶部极简一行：标题 + 搜索 + 视角切换 + 上传 -->
    <div class="flex flex-wrap items-end justify-between gap-3">
      <div class="min-w-0">
        <div class="flex items-baseline gap-2.5">
          <h1 class="m-0 text-xl font-semibold tracking-tight text-[var(--tone-ink)]">家族相册</h1>
          <span class="tone-count-pill tabular-nums">{{ photos.length }} 张影像</span>
        </div>
        <p class="m-0 mt-1 text-sm text-[var(--tone-ink-muted)]">
          收藏家族合照、长辈生活留影与老宅史料；支持在照片上点位标注族人并自动推算拍摄时龄。
        </p>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <div class="tone-search-box flex w-56 items-center gap-2 px-3">
          <Search :stroke-width="1.5" class="size-3.5 shrink-0 text-[var(--tone-ink-faint)]" />
          <input
            v-model="searchQuery"
            type="text"
            placeholder="搜索标题、地点、族人..."
            class="tone-search-input tone-focus w-full border-0 bg-transparent"
          >
        </div>

        <div class="tone-segmented" role="tablist" aria-label="相册视角">
          <button
            type="button"
            role="tab"
            :aria-selected="viewMode === 'grid'"
            :class="cn('tone-segment-btn tone-focus inline-flex items-center gap-1', viewMode === 'grid' && 'is-active')"
            @click="viewMode = 'grid'"
          >
            <LayoutGrid :stroke-width="1.5" class="size-3.5" />
            影集
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="viewMode === 'timeline'"
            :class="cn('tone-segment-btn tone-focus inline-flex items-center gap-1', viewMode === 'timeline' && 'is-active')"
            @click="viewMode = 'timeline'"
          >
            <Calendar :stroke-width="1.5" class="size-3.5" />
            年代轴
          </button>
        </div>

        <BaseButton
          v-if="!isReadOnly"
          variant="primary"
          size="sm"
          data-testid="open-upload-photo"
          @click="showUploadDialog = true"
        >
          <ImagePlus :stroke-width="1.5" class="size-4" />
          <span>上传照片</span>
        </BaseButton>
      </div>
    </div>

    <!-- 加载中 -->
    <div v-if="loading" class="flex items-center justify-center gap-2 py-24 text-sm text-[var(--tone-ink-faint)]">
      <Loader2 :stroke-width="1.5" class="size-4 animate-spin" />
      <span>正在载入家族影像...</span>
    </div>

    <!-- 空状态 -->
    <BaseEmptyState
      v-else-if="filteredPhotos.length === 0"
      size="lg"
      :title="photos.length === 0 ? '家族相册还是空的' : '未找到匹配的影像'"
      :description="
        photos.length === 0
          ? '上传第一张全家福、长辈生活照或老宅照片，并在图上标注出镜族人。'
          : '试试更换标题、地点或出镜族人的搜索词。'
      "
    >
      <BaseButton v-if="photos.length === 0 && !isReadOnly" variant="primary" @click="showUploadDialog = true">
        <ImagePlus :stroke-width="1.5" class="size-4" />
        上传第一张照片
      </BaseButton>
    </BaseEmptyState>

    <!-- 影集网格视角 -->
    <div v-else-if="viewMode === 'grid'" class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <article
        v-for="photo in filteredPhotos"
        :key="photo.id"
        class="tone-photo-card group flex cursor-pointer flex-col overflow-hidden"
        @click="openLightbox(photo)"
      >
        <div class="relative aspect-[4/3] w-full overflow-hidden bg-[var(--tone-bg-muted)]">
          <img
            v-if="blobUrls[photo.id]"
            :src="blobUrls[photo.id]"
            :alt="photo.title || '家族影像'"
            class="size-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
          >
          <div v-else class="flex size-full items-center justify-center text-xs text-[var(--tone-ink-faint)]">
            <Loader2 :stroke-width="1.5" class="size-4 animate-spin" />
          </div>

          <span
            v-if="photo.takenYear || photo.takenDate"
            class="tone-year-badge absolute top-2.5 left-2.5 px-2 py-0.5 tabular-nums"
          >
            {{ photo.takenDate || `${photo.takenYear} 年` }}
          </span>
        </div>

        <div class="flex flex-1 flex-col gap-2 p-3.5">
          <div class="flex items-start justify-between gap-2">
            <h3 class="m-0 truncate text-sm font-semibold text-[var(--tone-ink)]">
              {{ photo.title || '未命名影像' }}
            </h3>
            <span
              v-if="photo.location"
              class="inline-flex shrink-0 items-center gap-1 text-xs text-[var(--tone-ink-faint)]"
            >
              <MapPin :stroke-width="1.5" class="size-3" />
              <span class="max-w-[100px] truncate">{{ photo.location }}</span>
            </span>
          </div>

          <p v-if="photo.story" class="m-0 line-clamp-2 text-xs leading-relaxed text-[var(--tone-ink-muted)]">
            {{ photo.story }}
          </p>

          <div v-if="photo.tags.length > 0" class="mt-auto flex flex-wrap items-center gap-1 pt-1">
            <span
              v-for="tag in photo.tags.slice(0, 4)"
              :key="tag.id"
              class="tone-person-chip inline-flex items-center px-2 py-0.5"
            >
              @{{ tag.personName }}
            </span>
            <span v-if="photo.tags.length > 4" class="tone-person-chip px-2 py-0.5 tabular-nums">
              +{{ photo.tags.length - 4 }}
            </span>
          </div>
        </div>
      </article>
    </div>

    <!-- 年代记忆轴视角 -->
    <div v-else class="flex flex-col gap-8">
      <section v-for="group in decadeGroups" :key="group.label" class="flex flex-col gap-3">
        <div class="flex items-baseline gap-2">
          <h2 class="m-0 text-base font-semibold text-[var(--tone-ink)]">{{ group.label }}</h2>
          <span class="text-xs text-[var(--tone-ink-faint)] tabular-nums">{{ group.items.length }} 张</span>
        </div>
        <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <article
            v-for="photo in group.items"
            :key="photo.id"
            class="tone-photo-card group flex cursor-pointer flex-col overflow-hidden"
            @click="openLightbox(photo)"
          >
            <div class="relative aspect-[4/3] w-full overflow-hidden bg-[var(--tone-bg-muted)]">
              <img
                v-if="blobUrls[photo.id]"
                :src="blobUrls[photo.id]"
                :alt="photo.title || '家族影像'"
                class="size-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
              >
            </div>
            <div class="flex flex-1 flex-col gap-1.5 p-3.5">
              <div class="flex items-center justify-between gap-2">
                <h3 class="m-0 truncate text-sm font-semibold text-[var(--tone-ink)]">
                  {{ photo.title || '未命名影像' }}
                </h3>
                <span v-if="photo.takenDate || photo.takenYear" class="text-xs text-[var(--tone-ink-faint)] tabular-nums">
                  {{ photo.takenDate || `${photo.takenYear}年` }}
                </span>
              </div>
              <p v-if="photo.story" class="m-0 line-clamp-2 text-xs leading-relaxed text-[var(--tone-ink-muted)]">
                {{ photo.story }}
              </p>
            </div>
          </article>
        </div>
      </section>
    </div>

    <!-- 沉浸式「左图右档案」灯箱 -->
    <div
      v-if="activePhoto"
      class="fixed inset-0 z-[var(--tone-z-modal)] flex items-center justify-center bg-black/75 p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      @click.self="closeLightbox"
    >
      <div class="tone-lightbox flex max-h-[90vh] w-full max-w-6xl flex-col overflow-hidden lg:flex-row">
        <!-- 左侧：高清大图 + 点位标注层 -->
        <div class="relative flex min-h-[320px] flex-1 flex-col bg-neutral-950 lg:min-h-[540px]">
          <div class="relative flex flex-1 items-center justify-center overflow-hidden p-4">
            <div
              :class="cn('relative inline-block max-h-full max-w-full select-none', taggingMode && 'cursor-crosshair')"
              @click="handleImageClick"
            >
              <img
                v-if="blobUrls[activePhoto.id]"
                :src="blobUrls[activePhoto.id]"
                :alt="activePhoto.title || '家族影像'"
                class="block max-h-[72vh] max-w-full object-contain"
              >

              <!-- 已有坐标标注点 -->
              <template v-if="showTagsOnImage">
                <button
                  v-for="tag in activePhoto.tags"
                  :key="tag.id"
                  type="button"
                  :style="{ left: `${tag.posX}%`, top: `${tag.posY}%` }"
                  :class="
                    cn(
                      'tone-spot-pin absolute -translate-x-1/2 -translate-y-1/2 cursor-pointer',
                      hoveredTagId === tag.id && 'is-highlighted',
                    )
                  "
                  @click.stop="goCanvasPerson(tag.personId)"
                  @mouseenter="hoveredTagId = tag.id"
                  @mouseleave="hoveredTagId = null"
                >
                  <span class="tone-spot-dot block size-3 rounded-full" />
                  <span class="tone-spot-label pointer-events-none absolute top-full left-1/2 mt-1.5 -translate-x-1/2 whitespace-nowrap px-2 py-0.5">
                    {{ tag.personName }}
                  </span>
                </button>
              </template>

              <!-- 待确认的新标注点 -->
              <span
                v-if="pendingSpot"
                :style="{ left: `${pendingSpot.posX}%`, top: `${pendingSpot.posY}%` }"
                class="tone-spot-pending pointer-events-none absolute size-4 -translate-x-1/2 -translate-y-1/2 rounded-full"
              />
            </div>

            <!-- 左右切换箭头 -->
            <button
              v-if="filteredPhotos.length > 1"
              type="button"
              class="tone-lightbox-arrow absolute top-1/2 left-3 -translate-y-1/2 cursor-pointer"
              aria-label="上一张"
              @click="navigateLightbox(-1)"
            >
              <ChevronLeft :stroke-width="1.75" class="size-5" />
            </button>
            <button
              v-if="filteredPhotos.length > 1"
              type="button"
              class="tone-lightbox-arrow absolute top-1/2 right-3 -translate-y-1/2 cursor-pointer"
              aria-label="下一张"
              @click="navigateLightbox(1)"
            >
              <ChevronRight :stroke-width="1.75" class="size-5" />
            </button>
          </div>

          <!-- 大图底部控制条 -->
          <div class="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 bg-neutral-900/90 px-4 py-2.5 text-xs text-neutral-300">
            <div class="flex items-center gap-2">
              <button
                type="button"
                class="inline-flex cursor-pointer items-center gap-1.5 rounded-tone-sm border-0 bg-white/10 px-2.5 py-1 text-xs text-white transition-colors hover:bg-white/20"
                @click="showTagsOnImage = !showTagsOnImage"
              >
                <Eye v-if="showTagsOnImage" :stroke-width="1.5" class="size-3.5" />
                <EyeOff v-else :stroke-width="1.5" class="size-3.5" />
                <span>{{ showTagsOnImage ? '隐藏标注' : '显示标注' }}</span>
              </button>

              <button
                v-if="!isReadOnly"
                type="button"
                :class="
                  cn(
                    'inline-flex cursor-pointer items-center gap-1.5 rounded-tone-sm border-0 px-2.5 py-1 text-xs transition-colors',
                    taggingMode ? 'bg-white text-neutral-950 font-medium' : 'bg-white/10 text-white hover:bg-white/20',
                  )
                "
                @click="taggingMode = !taggingMode; pendingSpot = null"
              >
                <Crosshair :stroke-width="1.5" class="size-3.5" />
                <span>{{ taggingMode ? '点击照片任意位置标注...' : '在图上标注族人' }}</span>
              </button>
            </div>

            <span class="tabular-nums text-neutral-400">
              {{ activeIndex + 1 }} / {{ filteredPhotos.length }}
            </span>
          </div>
        </div>

        <!-- 右侧：记忆档案侧栏 -->
        <aside class="flex w-full shrink-0 flex-col border-t border-[var(--tone-border)] bg-[var(--tone-bg-surface)] lg:w-[360px] lg:border-t-0 lg:border-l">
          <div class="flex items-center justify-between gap-2 border-b border-[var(--tone-border-subtle)] px-4 py-3">
            <span class="text-sm font-semibold text-[var(--tone-ink)]">记忆档案</span>
            <div class="flex items-center gap-1">
              <Button v-if="!isReadOnly && !editingMeta" size="icon-sm" variant="ghost" title="编辑档案" @click="startEditMeta">
                <Pencil :stroke-width="1.5" class="size-3.5" />
              </Button>
              <Button v-if="!isReadOnly" size="icon-sm" variant="ghost" title="删除照片" @click="deleteConfirmOpen = true">
                <Trash2 :stroke-width="1.5" class="size-3.5 text-destructive" />
              </Button>
              <Button size="icon-sm" variant="ghost" title="关闭" @click="closeLightbox">
                <X :stroke-width="1.5" class="size-4" />
              </Button>
            </div>
          </div>

          <div class="flex flex-1 flex-col gap-5 overflow-y-auto p-4">
            <!-- 标注确认面板 -->
            <div v-if="pendingSpot" class="tone-pending-tag-box flex flex-col gap-2.5 p-3">
              <div class="text-xs font-medium text-[var(--tone-ink)]">选择该位置对应的家族成员</div>
              <AppSelect v-model="pendingPersonId" :options="allPeopleOptions" />
              <div class="flex justify-end gap-2">
                <BaseButton size="sm" variant="ghost" @click="pendingSpot = null">取消</BaseButton>
                <BaseButton size="sm" variant="primary" :disabled="savingTag || !pendingPersonId" @click="confirmAddTag">
                  {{ savingTag ? '保存中...' : '确认标注' }}
                </BaseButton>
              </div>
            </div>

            <!-- 档案信息（编辑态 vs 展示态） -->
            <form v-if="editingMeta" class="flex flex-col gap-3" @submit.prevent="saveMeta">
              <div>
                <Label class="mb-1 block text-xs">标题</Label>
                <Input v-model="metaDraft.title" placeholder="如：1988 年春节全家福" />
              </div>
              <div class="grid grid-cols-2 gap-2">
                <div>
                  <Label class="mb-1 block text-xs">拍摄年份</Label>
                  <Input v-model="metaDraft.takenYear" placeholder="如 1988" />
                </div>
                <div>
                  <Label class="mb-1 block text-xs">拍摄日期说明</Label>
                  <Input v-model="metaDraft.takenDate" placeholder="如 1988年春" />
                </div>
              </div>
              <div>
                <Label class="mb-1 block text-xs">拍摄地点</Label>
                <Input v-model="metaDraft.location" placeholder="如：老宅门前" />
              </div>
              <div>
                <Label class="mb-1 block text-xs">背后的故事</Label>
                <Textarea v-model="metaDraft.story" rows="4" placeholder="记录这张照片的背景、人物与回忆..." />
              </div>
              <div class="flex justify-end gap-2">
                <BaseButton size="sm" variant="ghost" @click="editingMeta = false">取消</BaseButton>
                <BaseButton size="sm" variant="primary" type="submit" :disabled="savingMeta">
                  {{ savingMeta ? '保存中...' : '保存档案' }}
                </BaseButton>
              </div>
            </form>

            <div v-else class="flex flex-col gap-2.5">
              <h2 class="m-0 text-base font-semibold text-[var(--tone-ink)]">
                {{ activePhoto.title || '未命名影像' }}
              </h2>
              <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--tone-ink-muted)]">
                <span v-if="activePhoto.takenDate || activePhoto.takenYear" class="inline-flex items-center gap-1 tabular-nums">
                  <Calendar :stroke-width="1.5" class="size-3.5" />
                  {{ activePhoto.takenDate || `${activePhoto.takenYear} 年` }}
                </span>
                <span v-if="activePhoto.location" class="inline-flex items-center gap-1">
                  <MapPin :stroke-width="1.5" class="size-3.5" />
                  {{ activePhoto.location }}
                </span>
              </div>
              <p v-if="activePhoto.story" class="m-0 whitespace-pre-wrap text-sm leading-relaxed text-[var(--tone-ink-secondary)]">
                {{ activePhoto.story }}
              </p>
              <p v-else class="m-0 text-xs text-[var(--tone-ink-faint)]">
                暂无背景故事，点击右上角编辑按钮可随时补充回忆。
              </p>
            </div>

            <!-- 出镜族人列表（自动计算拍摄时龄 + 画布定位） -->
            <div class="flex flex-col gap-2.5 border-t border-[var(--tone-border-subtle)] pt-4">
              <div class="flex items-center justify-between">
                <span class="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--tone-ink)]">
                  <Users :stroke-width="1.5" class="size-3.5 text-[var(--tone-ink-faint)]" />
                  出镜族人（{{ activePhoto.tags.length }}）
                </span>
              </div>

              <div v-if="activePhoto.tags.length > 0" class="flex flex-col gap-1.5">
                <div
                  v-for="tag in activePhoto.tags"
                  :key="tag.id"
                  :class="
                    cn(
                      'tone-tag-row flex items-center justify-between gap-2 px-2.5 py-2',
                      hoveredTagId === tag.id && 'is-highlighted',
                    )
                  "
                  @mouseenter="hoveredTagId = tag.id"
                  @mouseleave="hoveredTagId = null"
                >
                  <div class="min-w-0 flex-1">
                    <div class="flex items-center gap-1.5">
                      <span class="truncate text-sm font-medium text-[var(--tone-ink)]">{{ tag.personName }}</span>
                      <span v-if="generationMap.get(tag.personId)" class="text-xs text-[var(--tone-ink-faint)] tabular-nums">
                        第 {{ generationMap.get(tag.personId) }} 世
                      </span>
                    </div>
                    <div v-if="getAgeAtPhoto(tag.personId, activePhoto.takenYear)" class="text-xs text-[var(--tone-ink-muted)] tabular-nums">
                      {{ getAgeAtPhoto(tag.personId, activePhoto.takenYear) }}
                    </div>
                  </div>
                  <div class="flex shrink-0 items-center gap-1">
                    <Button size="icon-sm" variant="ghost" title="在画布中定位" @click="goCanvasPerson(tag.personId)">
                      <ArrowUpRight :stroke-width="1.5" class="size-3.5" />
                    </Button>
                    <Button v-if="!isReadOnly" size="icon-sm" variant="ghost" title="移除标注" @click="handleRemoveTag(tag)">
                      <X :stroke-width="1.5" class="size-3.5 text-[var(--tone-ink-faint)]" />
                    </Button>
                  </div>
                </div>
              </div>
              <p v-else class="m-0 text-xs text-[var(--tone-ink-faint)]">
                点击大图下方「在图上标注族人」，即可为合照或单人照关联族谱成员。
              </p>
            </div>
          </div>
        </aside>
      </div>
    </div>

    <!-- 上传照片弹窗 -->
    <BaseDialog v-model:visible="showUploadDialog" title="上传家族影像" maxWidth="520px">
      <form class="flex flex-col gap-4" @submit.prevent="handleUploadSubmit">
        <label class="tone-upload-drop flex cursor-pointer flex-col items-center justify-center gap-2 p-5 text-center">
          <input type="file" accept="image/*" class="hidden" @change="handleFileSelect">
          <img v-if="uploadPreviewUrl" :src="uploadPreviewUrl" alt="预览" class="max-h-48 rounded-tone-md object-contain">
          <template v-else>
            <ImagePlus :stroke-width="1.5" class="size-6 text-[var(--tone-ink-faint)]" />
            <span class="text-sm font-medium text-[var(--tone-ink)]">点击选择一张照片</span>
            <span class="text-xs text-[var(--tone-ink-faint)]">支持 JPG / PNG / WebP，最大 10MB</span>
          </template>
        </label>

        <div>
          <Label class="mb-1 block text-xs">标题（选填）</Label>
          <Input v-model="uploadForm.title" placeholder="如：1988 年春节全家福" />
        </div>

        <div class="grid grid-cols-2 gap-3">
          <div>
            <Label class="mb-1 block text-xs">拍摄年份（用于自动算年龄，选填）</Label>
            <Input v-model="uploadForm.takenYear" placeholder="如 1988" />
          </div>
          <div>
            <Label class="mb-1 block text-xs">拍摄地点（选填）</Label>
            <Input v-model="uploadForm.location" placeholder="如：老宅院内" />
          </div>
        </div>

        <div>
          <Label class="mb-1 block text-xs">背后的故事（选填）</Label>
          <Textarea v-model="uploadForm.story" rows="3" placeholder="写下这张照片的记忆与来历..." />
        </div>

        <div class="flex justify-end gap-2 pt-1">
          <BaseButton variant="ghost" type="button" @click="showUploadDialog = false">取消</BaseButton>
          <BaseButton variant="primary" type="submit" :disabled="!uploadFile || uploading">
            {{ uploading ? '上传中...' : '确认上传' }}
          </BaseButton>
        </div>
      </form>
    </BaseDialog>

    <ConfirmDialog
      v-model="deleteConfirmOpen"
      title="删除这张照片？"
      message="删除后将同时移除该照片上的人物标注，且无法恢复。"
      confirmLabel="删除"
      tone="danger"
      @confirm="confirmDeletePhoto"
    />
  </div>
</template>

<style scoped>
.tone-count-pill {
  padding: 2px 8px;
  border-radius: var(--tone-radius-pill);
  background-color: var(--tone-bg-muted);
  color: var(--tone-ink-muted);
  font-size: var(--tone-text-xs);
}

.tone-search-box {
  height: 36px;
  border: 1px solid var(--tone-border);
  border-radius: var(--tone-radius-md);
  corner-shape: var(--tone-corner-shape);
  background-color: var(--tone-bg-surface);
}

.tone-search-input {
  height: 100%;
  font-size: var(--tone-text-sm);
  color: var(--tone-ink);
}

.tone-search-input::placeholder {
  color: var(--tone-ink-faint);
}

.tone-segmented {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px;
  border-radius: var(--tone-radius-md);
  corner-shape: var(--tone-corner-shape);
  background-color: var(--tone-bg-muted);
}

.tone-segment-btn {
  height: 28px;
  padding: 0 10px;
  border: 0;
  border-radius: var(--tone-radius-sm);
  corner-shape: var(--tone-corner-shape);
  background: transparent;
  color: var(--tone-ink-muted);
  font-size: var(--tone-text-xs);
  font-weight: var(--tone-weight-medium);
  cursor: pointer;
}

.tone-segment-btn.is-active {
  background-color: var(--tone-bg-surface);
  color: var(--tone-ink);
  box-shadow: var(--tone-shadow-xs);
}

.tone-photo-card {
  border: 1px solid var(--tone-border);
  border-radius: var(--tone-radius-lg);
  corner-shape: var(--tone-corner-shape);
  background-color: var(--tone-bg-surface);
  transition: border-color var(--duration-fast) ease;
}

.tone-photo-card:hover {
  border-color: var(--tone-border-strong);
}

.tone-year-badge {
  border-radius: var(--tone-radius-pill);
  background-color: rgba(9, 9, 11, 0.72);
  color: var(--tone-neutral-0);
  font-size: var(--tone-text-xs);
}

.tone-person-chip {
  border-radius: var(--tone-radius-pill);
  background-color: var(--tone-bg-muted);
  color: var(--tone-ink-secondary);
  font-size: var(--tone-text-xs);
}

.tone-lightbox {
  border: 1px solid var(--tone-border);
  border-radius: var(--tone-radius-lg);
  background-color: var(--tone-bg-surface);
}

.tone-lightbox-arrow {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  border: 0;
  border-radius: var(--tone-radius-pill);
  background-color: rgba(9, 9, 11, 0.55);
  color: var(--tone-neutral-0);
  transition: background-color var(--duration-fast) ease;
}

.tone-lightbox-arrow:hover {
  background-color: rgba(9, 9, 11, 0.85);
}

.tone-spot-pin {
  border: 0;
  padding: 0;
  background: transparent;
}

.tone-spot-dot {
  border: 2px solid var(--tone-neutral-0);
  background-color: rgba(9, 9, 11, 0.75);
  transition: transform var(--duration-fast) ease;
}

.tone-spot-pin.is-highlighted .tone-spot-dot,
.tone-spot-pin:hover .tone-spot-dot {
  transform: scale(1.25);
  background-color: var(--tone-neutral-0);
}

.tone-spot-label {
  border-radius: var(--tone-radius-sm);
  background-color: rgba(9, 9, 11, 0.82);
  color: var(--tone-neutral-0);
  font-size: var(--tone-text-xs);
}

.tone-spot-pending {
  border: 2px solid var(--tone-neutral-0);
  background-color: rgba(37, 99, 235, 0.9);
}

.tone-pending-tag-box {
  border: 1px solid var(--tone-border);
  border-radius: var(--tone-radius-md);
  background-color: var(--tone-bg-sidebar);
}

.tone-tag-row {
  border-radius: var(--tone-radius-md);
  background-color: var(--tone-bg-sidebar);
  transition: background-color var(--duration-fast) ease;
}

.tone-tag-row.is-highlighted,
.tone-tag-row:hover {
  background-color: var(--tone-bg-hover);
}

.tone-upload-drop {
  border: 1px dashed var(--tone-border-strong);
  border-radius: var(--tone-radius-lg);
  background-color: var(--tone-bg-sidebar);
  transition: border-color var(--duration-fast) ease;
}

.tone-upload-drop:hover {
  border-color: var(--tone-ink);
}
</style>
