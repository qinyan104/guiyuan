<script setup lang="ts">
import { CheckCircle2, Clock, Loader2 } from 'lucide-vue-next'
import { computed, onMounted, ref } from 'vue'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'
import { Textarea } from '@/components/ui/textarea'
import { getMyProfile, submitProfileChange, type MyProfile, type MyProfilePerson } from '../api/profile'
import AppSelect from '../components/AppSelect.vue'
import BaseButton from '../components/BaseButton.vue'
import BaseEmptyState from '../components/BaseEmptyState.vue'
import BaseTag from '../components/BaseTag.vue'
import ConfirmDialog from '../components/ConfirmDialog.vue'
import PoeticHeader from '../components/PoeticHeader.vue'

const loading = ref(true)
const profile = ref<MyProfile | null>(null)
const error = ref<string | null>(null)

const form = ref<MyProfilePerson>({
  name: '',
  gender: 'unknown',
  birth: '',
  death: '',
  deceased: false,
  note: '',
  avatarUrl: '',
})
const avatarPreview = ref<string | null>(null)
const avatarFile = ref<File | null>(null)

const submitting = ref(false)
const showConfirm = ref(false)
const submitSuccess = ref(false)

async function loadProfile() {
  loading.value = true
  error.value = null
  try {
    profile.value = await getMyProfile()
    resetForm()
  } catch (e: unknown) {
    error.value = e instanceof Error ? e.message : '加载失败'
  } finally {
    loading.value = false
  }
}

onMounted(loadProfile)

function resetForm() {
  if (!profile.value) return
  form.value = { ...profile.value.person }
  avatarPreview.value = profile.value.person.avatarUrl || null
  avatarFile.value = null
}

const hasChanges = computed(() => {
  if (!profile.value) return false
  const p = profile.value.person
  return (
    form.value.name !== p.name ||
    form.value.gender !== p.gender ||
    (form.value.birth || '') !== (p.birth || '') ||
    (form.value.death || '') !== (p.death || '') ||
    form.value.deceased !== p.deceased ||
    (form.value.note || '') !== (p.note || '') ||
    avatarFile.value !== null
  )
})

const changedFields = computed(() => {
  if (!profile.value) return []
  const p = profile.value.person
  const fields: string[] = []
  if (form.value.name !== p.name) fields.push('姓名')
  if (form.value.gender !== p.gender) fields.push('性别')
  if ((form.value.birth || '') !== (p.birth || '')) fields.push('出生')
  if ((form.value.death || '') !== (p.death || '')) fields.push('逝世')
  if (form.value.deceased !== p.deceased) fields.push('在世状态')
  if ((form.value.note || '') !== (p.note || '')) fields.push('注记')
  if (avatarFile.value) fields.push('头像')
  return fields
})

function handleAvatarChange(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  if (file.size > 5 * 1024 * 1024) {
    alert('图片大小不能超过 5MB')
    return
  }
  compressImage(file)
    .then(blob => {
      avatarFile.value = new File([blob], file.name, { type: 'image/jpeg' })
      avatarPreview.value = URL.createObjectURL(blob)
    })
    .catch(err => {
      alert(err.message || '图片处理失败')
    })
}

async function compressImage(file: File): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    const url = URL.createObjectURL(file)
    const timeout = setTimeout(() => {
      URL.revokeObjectURL(url)
      reject(new Error('图片加载超时'))
    }, 10000)

    img.onerror = () => {
      clearTimeout(timeout)
      URL.revokeObjectURL(url)
      reject(new Error('图片加载失败'))
    }

    img.onload = () => {
      clearTimeout(timeout)
      URL.revokeObjectURL(url)
      try {
        const canvas = document.createElement('canvas')
        const maxSize = 200
        let w = img.width
        let h = img.height
        if (w > maxSize || h > maxSize) {
          if (w > h) {
            h = Math.round((h * maxSize) / w)
            w = maxSize
          } else {
            w = Math.round((w * maxSize) / h)
            h = maxSize
          }
        }
        canvas.width = w
        canvas.height = h
        const ctx = canvas.getContext('2d')
        if (!ctx) {
          reject(new Error('Canvas 不可用'))
          return
        }
        ctx.drawImage(img, 0, 0, w, h)
        canvas.toBlob(
          blob => {
            if (!blob) {
              reject(new Error('图片压缩失败'))
              return
            }
            resolve(blob)
          },
          'image/jpeg',
          0.85,
        )
      } catch (e) {
        reject(e)
      }
    }
    img.src = url
  })
}

async function handleSubmit() {
  if (!profile.value || !hasChanges.value) return
  showConfirm.value = true
}

async function confirmSubmit() {
  if (!profile.value) return
  showConfirm.value = false
  submitting.value = true
  try {
    const changes: Record<string, unknown> = {}
    const p = profile.value.person
    if (form.value.name !== p.name) changes.name = form.value.name
    if (form.value.gender !== p.gender) changes.gender = form.value.gender
    if ((form.value.birth || '') !== (p.birth || '')) changes.birth = form.value.birth || null
    if ((form.value.death || '') !== (p.death || '')) changes.death = form.value.death || null
    if (form.value.deceased !== p.deceased) changes.deceased = String(form.value.deceased)
    if ((form.value.note || '') !== (p.note || '')) changes.note = form.value.note || null
    if (avatarFile.value) {
      const reader = new FileReader()
      const base64 = await new Promise<string>(resolve => {
        reader.onload = () => resolve(reader.result as string)
        reader.readAsDataURL(avatarFile.value!)
      })
      changes.avatar = base64
    }
    await submitProfileChange(changes)
    submitSuccess.value = true
    await loadProfile()
  } catch (e: unknown) {
    alert(e instanceof Error ? e.message : '提交失败')
  } finally {
    submitting.value = false
  }
}

function genderLabel(g: string) {
  if (g === 'male') return '男'
  if (g === 'female') return '女'
  return '未知'
}
</script>

<template>
  <div class="w-full">
    <div class="mx-auto max-w-[1000px]">
      <!-- Loading -->
      <div v-if="loading" class="flex justify-center py-16">
        <Loader2 class="size-6 animate-spin text-primary" />
      </div>

      <!-- Error: No linked person -->
      <BaseEmptyState
        v-else-if="error"
        size="lg"
        icon="users"
        title="暂未关联族谱人物"
        description="您的账号尚未关联到族谱中的人物。请联系管理员进行账号派生。"
      />

      <!-- Pending approval banner -->
      <Alert v-else-if="profile?.hasPendingChanges && !submitSuccess" variant="warning" class="mb-5">
        <Clock class="size-4 shrink-0" />
        <AlertDescription>您的修改已提交，等待管理员审核。审核期间无法再次提交。</AlertDescription>
      </Alert>

      <!-- Submit success banner -->
      <Alert v-else-if="submitSuccess" variant="success" class="mb-5">
        <CheckCircle2 class="size-4 shrink-0" />
        <AlertDescription>修改已提交，等待管理员审核。</AlertDescription>
        <BaseButton
          variant="ghost"
          size="sm"
          @click="submitSuccess = false; loadProfile()"
        >
          刷新状态
        </BaseButton>
      </Alert>

      <!-- Main content -->
      <template v-else-if="profile">
        <PoeticHeader :eyebrow="profile.publication.title" title="个人信息" />

        <div class="grid grid-cols-1 gap-6 md:grid-cols-[1fr_320px]">
          <!-- Form -->
          <div class="flex flex-col gap-4">
            <Card>
              <CardContent class="flex flex-col gap-4">
                <div class="flex flex-col gap-1.5">
                  <Label for="profile-name">姓名</Label>
                  <Input id="profile-name" v-model="form.name" type="text" :disabled="profile.hasPendingChanges" />
                </div>

                <div class="flex flex-col gap-1.5">
                  <Label>性别</Label>
                  <AppSelect
                    v-model="form.gender"
                    class="w-full"
                    aria-label="性别"
                    :disabled="profile.hasPendingChanges"
                    :options="[
                      { value: 'male', label: '男' },
                      { value: 'female', label: '女' },
                      { value: 'unknown', label: '未知' },
                    ]"
                  />
                </div>

                <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div class="flex flex-col gap-1.5">
                    <Label for="profile-birth">出生</Label>
                    <Input
                      id="profile-birth"
                      v-model="form.birth"
                      type="text"
                      placeholder="如：1990 或 1990-01-15"
                      :disabled="profile.hasPendingChanges"
                    />
                  </div>
                  <div class="flex flex-col gap-1.5">
                    <Label for="profile-death">逝世</Label>
                    <Input
                      id="profile-death"
                      v-model="form.death"
                      type="text"
                      placeholder="如：2020"
                      :disabled="profile.hasPendingChanges || form.deceased === false"
                    />
                  </div>
                </div>

                <label class="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-foreground">
                  <input v-model="form.deceased" type="checkbox" class="size-4 accent-primary" :disabled="profile.hasPendingChanges" />
                  <span>已故</span>
                </label>

                <div class="flex flex-col gap-1.5">
                  <Label>头像</Label>
                  <div class="flex items-center gap-3.5">
                    <div v-if="avatarPreview" class="size-16 shrink-0 overflow-hidden rounded-full border border-border">
                      <img :src="avatarPreview" alt="头像预览" class="size-full object-cover" />
                    </div>
                    <input
                      type="file"
                      accept="image/*"
                      class="text-xs text-muted-foreground file:mr-3 file:rounded-md file:border file:border-border file:bg-secondary file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-foreground hover:file:bg-accent"
                      :disabled="profile.hasPendingChanges"
                      @change="handleAvatarChange"
                    />
                  </div>
                </div>

                <div class="flex flex-col gap-1.5">
                  <Label for="profile-note">注记</Label>
                  <Textarea id="profile-note" v-model="form.note" rows="3" :disabled="profile.hasPendingChanges" />
                </div>
              </CardContent>
            </Card>

            <div class="flex justify-end gap-2.5">
              <BaseButton
                variant="ghost"
                :disabled="!hasChanges || profile.hasPendingChanges"
                @click="resetForm"
              >
                重置
              </BaseButton>
              <BaseButton
                variant="primary"
                :disabled="!hasChanges || submitting || profile.hasPendingChanges"
                @click="handleSubmit"
              >
                {{ submitting ? '提交中...' : '提交审核' }}
              </BaseButton>
            </div>
          </div>

          <!-- Preview -->
          <div class="md:sticky md:top-7 md:self-start">
            <Card>
              <CardContent class="flex flex-col gap-3.5">
                <span class="text-[11px] font-medium tracking-widest text-muted-foreground uppercase">预览卡片</span>
                <div
                  class="rounded-xl border border-border/80 bg-background p-4 transition-opacity"
                  :class="{ 'opacity-60': form.deceased }"
                >
                  <div class="mb-3 size-14 overflow-hidden rounded-full">
                    <img v-if="avatarPreview" :src="avatarPreview" alt="" class="size-full object-cover" />
                    <div
                      v-else
                      class="flex size-full items-center justify-center bg-primary font-serif text-lg font-medium text-primary-foreground"
                    >
                      {{ form.name?.charAt(0) || '?' }}
                    </div>
                  </div>
                  <div class="mb-3 flex flex-wrap items-center gap-2">
                    <h3 class="m-0 font-serif text-base font-medium text-foreground">{{ form.name || '未填写' }}</h3>
                    <span class="text-xs text-muted-foreground">{{ genderLabel(form.gender) }}</span>
                    <BaseTag v-if="form.deceased" size="sm" pill>已故</BaseTag>
                    <BaseTag v-else size="sm" pill variant="success">在世</BaseTag>
                  </div>
                  <Separator class="my-2.5" />
                  <div class="flex flex-col gap-1.5 text-xs">
                    <div v-if="form.birth" class="flex gap-2">
                      <span class="min-w-8 shrink-0 text-muted-foreground">出生</span>
                      <span class="text-foreground">{{ form.birth }}</span>
                    </div>
                    <div v-if="form.death" class="flex gap-2">
                      <span class="min-w-8 shrink-0 text-muted-foreground">逝世</span>
                      <span class="text-foreground">{{ form.death }}</span>
                    </div>
                    <div v-if="form.note" class="flex gap-2">
                      <span class="min-w-8 shrink-0 text-muted-foreground">注记</span>
                      <span class="text-foreground">{{ form.note }}</span>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </template>
    </div>

    <!-- Confirm Submit Dialog -->
    <ConfirmDialog
      :modelValue="showConfirm"
      title="确认提交修改"
      :message="`将提交以下字段的修改：${changedFields.join('、')}。\n\n提交后需等待管理员审核通过后才会生效。`"
      confirmLabel="确认提交"
      tone="warning"
      @confirm="confirmSubmit"
      @cancel="showConfirm = false"
      @update:model-value="(v: boolean) => { if (!v) showConfirm = false }"
    />
  </div>
</template>
