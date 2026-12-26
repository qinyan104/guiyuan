<script setup lang="ts">
import { ref } from 'vue'
import type { LocalMediaPhoto, PublicationData } from '@guiyuan/core'

const props = defineProps<{
  publication: PublicationData
  photos: LocalMediaPhoto[]
}>()

const emit = defineEmits<{
  addPhoto: [payload: { title: string; caption: string; takenAt: string; mimeType: string; dataUrl: string; personIds: string[] }]
  deletePhoto: [photoId: string]
}>()

const title = ref('')
const caption = ref('')
const takenAt = ref('')
const selectedPersonIds = ref<string[]>([])
const previewPhoto = ref<LocalMediaPhoto | null>(null)
const errorMessage = ref('')

function togglePerson(id: string) {
  if (selectedPersonIds.value.includes(id)) {
    selectedPersonIds.value = selectedPersonIds.value.filter(item => item !== id)
  } else {
    selectedPersonIds.value = [...selectedPersonIds.value, id]
  }
}

function handleFileChange(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  if (!file.type.startsWith('image/')) {
    errorMessage.value = '请选择图片文件（PNG / JPG / WebP）。'
    return
  }
  if (file.size > 10 * 1024 * 1024) {
    errorMessage.value = '单张图片不能超过 10MB。'
    return
  }
  errorMessage.value = ''
  const reader = new FileReader()
  reader.onload = () => {
    const dataUrl = typeof reader.result === 'string' ? reader.result : ''
    if (!dataUrl) return
    emit('addPhoto', {
      title: title.value.trim() || file.name.replace(/\.[^.]+$/, ''),
      caption: caption.value.trim(),
      takenAt: takenAt.value.trim(),
      mimeType: file.type,
      dataUrl,
      personIds: [...selectedPersonIds.value],
    })
    title.value = ''
    caption.value = ''
    takenAt.value = ''
    selectedPersonIds.value = []
    input.value = ''
  }
  reader.readAsDataURL(file)
}

function personName(id: string): string {
  return props.publication.people[id]?.name || id
}
</script>

<template>
  <div class="gallery-wrap">
    <section class="upload-card">
      <div class="upload-header">
        <h3>上传家族照片</h3>
        <p class="muted">照片直接保存在本地设备，按内容哈希自动去重，不经过云端。</p>
      </div>
      <div class="upload-grid">
        <input v-model="title" class="input" placeholder="照片标题（如 2026 春节全家福）" />
        <input v-model="takenAt" class="input" placeholder="拍摄时间（如 2026-01）" />
        <input v-model="caption" class="input" placeholder="照片故事或拍摄地点" />
        <label class="btn btn-primary upload-btn">
          选择本地图片
          <input type="file" accept="image/png,image/jpeg,image/webp" hidden @change="handleFileChange" />
        </label>
      </div>
      <div v-if="Object.keys(publication.people).length > 0" class="tag-picker">
        <span class="tag-label">关联人物：</span>
        <button
          v-for="p in Object.values(publication.people)"
          :key="p.id"
          type="button"
          class="tag-chip"
          :class="{ active: selectedPersonIds.includes(p.id) }"
          @click="togglePerson(p.id)"
        >
          {{ p.name }}
        </button>
      </div>
      <p v-if="errorMessage" class="error-text">{{ errorMessage }}</p>
    </section>

    <section v-if="photos.length > 0" class="photo-grid">
      <article v-for="photo in photos" :key="photo.id" class="photo-card">
        <img :src="photo.dataUrl" :alt="photo.title" class="photo-img" @click="previewPhoto = photo" />
        <div class="photo-body">
          <div class="photo-title-row">
            <strong>{{ photo.title }}</strong>
            <span v-if="photo.takenAt" class="muted">{{ photo.takenAt }}</span>
          </div>
          <p v-if="photo.caption" class="photo-caption">{{ photo.caption }}</p>
          <div v-if="photo.personIds.length > 0" class="photo-tags">
            <span v-for="pid in photo.personIds" :key="pid" class="tag-pill">{{ personName(pid) }}</span>
          </div>
          <div class="photo-actions">
            <button class="btn" type="button" @click="previewPhoto = photo">查看大图</button>
            <button class="btn btn-danger" type="button" @click="emit('deletePhoto', photo.id)">删除</button>
          </div>
        </div>
      </article>
    </section>

    <div v-else class="empty-gallery">
      <p>还没有家族照片，点击上方「选择本地图片」添加第一张合照或个人留影。</p>
    </div>

    <div v-if="previewPhoto" class="lightbox" @click="previewPhoto = null">
      <div class="lightbox-inner" @click.stop>
        <img :src="previewPhoto.dataUrl" :alt="previewPhoto.title" />
        <div class="lightbox-meta">
          <strong>{{ previewPhoto.title }}</strong>
          <span v-if="previewPhoto.caption">{{ previewPhoto.caption }}</span>
          <button class="btn" type="button" @click="previewPhoto = null">关闭</button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.gallery-wrap {
  flex: 1;
  padding: 24px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.upload-card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 12px;
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.upload-header h3 {
  margin: 0;
  font-size: 15px;
}

.muted {
  margin: 4px 0 0;
  font-size: 12px;
  color: var(--text-muted);
}

.upload-grid {
  display: grid;
  grid-template-columns: 1fr 150px 1fr auto;
  gap: 10px;
}

.upload-btn {
  white-space: nowrap;
}

.tag-picker {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.tag-label {
  font-size: 12px;
  color: var(--text-muted);
}

.tag-chip {
  padding: 4px 10px;
  border-radius: 999px;
  border: 1px solid var(--border);
  background: var(--bg-subtle);
  font-size: 12px;
  cursor: pointer;
}

.tag-chip.active {
  background: var(--primary);
  color: var(--primary-fg);
  border-color: var(--primary);
}

.error-text {
  margin: 0;
  font-size: 12px;
  color: var(--danger);
}

.photo-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 16px;
}

.photo-card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 12px;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.photo-img {
  width: 100%;
  height: 180px;
  object-fit: cover;
  cursor: zoom-in;
  background: var(--bg-subtle);
}

.photo-body {
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.photo-title-row {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 8px;
}

.photo-caption {
  margin: 0;
  font-size: 12px;
  color: var(--text-muted);
}

.photo-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.tag-pill {
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--bg-subtle);
  border: 1px solid var(--border);
  font-size: 11px;
}

.photo-actions {
  display: flex;
  gap: 8px;
  margin-top: 4px;
}

.empty-gallery {
  margin: auto;
  text-align: center;
  color: var(--text-muted);
}

.lightbox {
  position: fixed;
  inset: 0;
  z-index: 100;
  background: rgba(15, 23, 42, 0.78);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
}

.lightbox-inner {
  max-width: 90vw;
  max-height: 90vh;
  background: var(--surface);
  border-radius: 12px;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.lightbox-inner img {
  max-width: 85vw;
  max-height: 75vh;
  object-fit: contain;
}

.lightbox-meta {
  padding: 12px 16px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
</style>
