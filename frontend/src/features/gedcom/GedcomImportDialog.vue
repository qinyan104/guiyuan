<script setup lang="ts">
import { ref, computed, inject } from 'vue'
import { useRouter } from 'vue-router'
import { AlertTriangle, ArrowRight, CheckCircle2, FileText, FileUp, RotateCcw } from 'lucide-vue-next'
import { PUBLICATION_CONTEXT_KEY } from '../../types/family'
import BaseDialog from '../../components/BaseDialog.vue'
import BaseButton from '../../components/BaseButton.vue'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { importGedcom, mergeGedcom, type GedcomImportResult, type GedcomMergeResult } from './gedcom'

const props = defineProps<{
  visible: boolean
  currentPubId?: number | null
}>()

const emit = defineEmits<{
  (e: 'update:visible', value: boolean): void
  (e: 'imported', result: GedcomImportResult | GedcomMergeResult): void
}>()

const router = useRouter()
const context = inject(PUBLICATION_CONTEXT_KEY, null)
const fileInput = ref<HTMLInputElement | null>(null)
const selectedFile = ref<File | null>(null)
const importMode = ref<'new' | 'merge'>('new')
const loading = ref(false)
const error = ref<string | null>(null)
const result = ref<GedcomImportResult | GedcomMergeResult | null>(null)
const isDragOver = ref(false)

const displayVisible = computed({
  get: () => props.visible,
  set: (v: boolean) => emit('update:visible', v),
})

function onFileSelect(e: Event) {
  const input = e.target as HTMLInputElement
  if (input.files && input.files.length > 0) {
    const file = input.files[0]
    if (file.size > 10 * 1024 * 1024) {
      error.value = '文件过大，请上传 10MB 以内的文件'
      return
    }
    selectedFile.value = file
    error.value = null
    result.value = null
  }
}

function onDrop(e: DragEvent) {
  isDragOver.value = false
  const files = e.dataTransfer?.files
  if (files && files.length > 0) {
    const file = files[0]
    if (file.size > 10 * 1024 * 1024) {
      error.value = '文件过大，请上传 10MB 以内的文件'
      return
    }
    selectedFile.value = file
    error.value = null
    result.value = null
  }
}

function onDragOver(e: DragEvent) {
  e.preventDefault()
  isDragOver.value = true
}

function onDragLeave() {
  isDragOver.value = false
}

async function handleImport() {
  if (!selectedFile.value) return

  loading.value = true
  error.value = null
  result.value = null

  try {
    if (importMode.value === 'merge' && props.currentPubId) {
      if (context) {
        await context.saveToServer()
        if (context.syncStatus.value !== 'saved') {
          throw new Error('当前修改尚未保存，请完成同步或处理冲突后再合并。')
        }
      }
      result.value = await mergeGedcom(props.currentPubId, selectedFile.value)
      await context?.reloadFromServer?.()
    } else {
      result.value = await importGedcom(selectedFile.value)
    }
    emit('imported', result.value)
  } catch (err: unknown) {
    error.value = err instanceof Error ? err.message : '导入失败，请检查文件格式'
  } finally {
    loading.value = false
  }
}

function goToPublication() {
  if (result.value && 'pubId' in result.value) {
    displayVisible.value = false
    router.push(`/publication/${result.value.pubId}`)
  }
}

function reset() {
  selectedFile.value = null
  error.value = null
  result.value = null
  loading.value = false
}

function handleVisibilityChange(val: boolean) {
  if (!val) {
    reset()
  }
  displayVisible.value = val
}
</script>

<template>
  <BaseDialog
    :visible="displayVisible"
    title="导入 GEDCOM 文件"
    maxWidth="480px"
    @update:visible="handleVisibilityChange"
  >
    <template #header>
      <div class="flex flex-col gap-1">
        <h2 class="m-0 text-base font-semibold text-foreground">导入 GEDCOM 文件</h2>
        <p class="m-0 text-xs text-muted-foreground">支持标准 GEDCOM 5.5 格式，创建新族谱或合并至当前族谱</p>
      </div>
    </template>

    <!-- 未选择文件：显示上传区域 -->
    <div
      v-if="!selectedFile && !result"
      class="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors"
      :class="
        isDragOver
          ? 'border-primary bg-muted/70'
          : 'border-border bg-muted/30 hover:border-foreground/30 hover:bg-muted/50'
      "
      @drop.prevent="onDrop"
      @dragover="onDragOver"
      @dragleave="onDragLeave"
      @click="fileInput?.click()"
    >
      <input
        ref="fileInput"
        type="file"
        accept=".ged,.GED"
        class="hidden"
        @change="onFileSelect"
      />
      <div class="mb-3 flex size-11 items-center justify-center rounded-lg border border-border bg-card text-foreground">
        <FileUp class="size-5" />
      </div>
      <p class="m-0 mb-1.5 text-sm font-semibold text-foreground">
        拖拽 .ged 文件到此处，或点击选择文件
      </p>
      <p class="m-0 text-xs text-muted-foreground">
        支持 GEDCOM 5.5 格式，兼容大多数族谱软件导出的文件（10MB 以内）
      </p>
    </div>

    <!-- 已选择文件：显示文件信息和导入选项 -->
    <div v-if="selectedFile && !result" class="flex flex-col gap-4">
      <div class="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/35 px-3.5 py-2.5">
        <div class="flex min-w-0 items-center gap-3">
          <div class="flex size-9 shrink-0 items-center justify-center rounded-lg border border-border bg-card text-foreground">
            <FileText class="size-4" />
          </div>
          <div class="min-w-0">
            <p class="m-0 truncate text-sm font-medium text-foreground">{{ selectedFile.name }}</p>
            <p class="m-0 mt-0.5 text-xs text-muted-foreground">
              {{ (selectedFile.size / 1024).toFixed(1) }} KB
            </p>
          </div>
        </div>
        <Button type="button" size="sm" variant="outline" @click="selectedFile = null">
          更换文件
        </Button>
      </div>

      <!-- 导入模式选择 -->
      <div class="flex flex-col gap-2">
        <label
          class="flex cursor-pointer items-start gap-3 rounded-lg border px-3.5 py-3 transition-colors"
          :class="
            importMode === 'new'
              ? 'border-foreground bg-card ring-1 ring-foreground/15'
              : 'border-border bg-card hover:border-foreground/30'
          "
        >
          <input
            v-model="importMode"
            type="radio"
            value="new"
            class="mt-1 accent-primary"
          />
          <span class="flex flex-col gap-0.5">
            <strong class="text-sm font-medium text-foreground">创建新族谱</strong>
            <small class="text-xs text-muted-foreground">从 GEDCOM 文件创建一个全新的族谱</small>
          </span>
        </label>

        <label
          class="flex items-start gap-3 rounded-lg border px-3.5 py-3 transition-colors"
          :class="[
            !currentPubId
              ? 'cursor-not-allowed border-border bg-muted/40 opacity-55'
              : importMode === 'merge'
                ? 'cursor-pointer border-foreground bg-card ring-1 ring-foreground/15'
                : 'cursor-pointer border-border bg-card hover:border-foreground/30',
          ]"
        >
          <input
            v-model="importMode"
            type="radio"
            value="merge"
            :disabled="!currentPubId"
            class="mt-1 accent-primary"
          />
          <span class="flex flex-col gap-0.5">
            <strong class="text-sm font-semibold text-foreground">合并到当前族谱</strong>
            <small class="text-xs text-muted-foreground">
              将文件中的人物和家庭全部新增到当前族谱，重复导入会产生重复记录
            </small>
          </span>
        </label>
      </div>

      <!-- 错误提示 -->
      <Alert v-if="error" variant="destructive" class="rounded-xl">
        <AlertTriangle class="size-4" />
        <AlertDescription>{{ error }}</AlertDescription>
      </Alert>

      <!-- 导入按钮 -->
      <BaseButton block variant="primary" :loading="loading" @click="handleImport">
        {{ loading ? '导入中...' : '开始导入' }}
      </BaseButton>
    </div>

    <!-- 导入成功：显示结果 -->
    <div v-if="result" class="flex flex-col gap-4">
      <div class="flex items-center gap-2.5">
        <div class="flex size-9 items-center justify-center rounded-lg border border-success/25 bg-success/10 text-success">
          <CheckCircle2 class="size-4" />
        </div>
        <div>
          <h3 class="m-0 text-base font-semibold text-foreground">导入成功</h3>
          <p class="m-0 text-xs text-muted-foreground">已成功解析并写入族谱档案</p>
        </div>
      </div>

      <div class="grid grid-cols-2 gap-3">
        <div class="flex flex-col items-center rounded-lg border border-border bg-muted/35 px-4 py-3.5">
          <span class="text-2xl font-semibold tabular-nums text-foreground">
            {{ 'personCount' in result ? result.personCount : result.newPersons }}
          </span>
          <span class="mt-0.5 text-xs text-muted-foreground">个人物</span>
        </div>
        <div class="flex flex-col items-center rounded-lg border border-border bg-muted/35 px-4 py-3.5">
          <span class="text-2xl font-semibold tabular-nums text-foreground">
            {{ 'familyCount' in result ? result.familyCount : result.newFamilies }}
          </span>
          <span class="mt-0.5 text-xs text-muted-foreground">个家庭</span>
        </div>
      </div>

      <!-- 警告信息 -->
      <div
        v-if="result.warnings.length > 0"
        class="rounded-lg border border-warning/30 bg-warning/10 px-4 py-3 text-foreground"
      >
        <p class="m-0 mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-warning">
          <AlertTriangle class="size-3.5 shrink-0" />
          <span>{{ result.warnings.length }} 条提醒：</span>
        </p>
        <ul class="m-0 list-disc space-y-1 pl-4 text-xs leading-relaxed text-muted-foreground">
          <li v-for="(w, i) in result.warnings" :key="i">{{ w }}</li>
        </ul>
      </div>

      <div class="flex items-center justify-end gap-2 pt-1">
        <Button type="button" variant="outline" @click="reset">
          <RotateCcw class="size-3.5" />
          <span>继续导入</span>
        </Button>
        <BaseButton
          v-if="'pubId' in result"
          variant="primary"
          @click="goToPublication"
        >
          <span>查看族谱</span>
          <ArrowRight class="size-4" />
        </BaseButton>
      </div>
    </div>
  </BaseDialog>
</template>
