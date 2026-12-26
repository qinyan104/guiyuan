<script setup lang="ts">
import { CheckCircle2, Crosshair, Info, RefreshCw } from 'lucide-vue-next'
import { computed, onMounted, ref, watch } from 'vue'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import BaseButton from '../../components/BaseButton.vue'
import BaseEmptyState from '../../components/BaseEmptyState.vue'
import BaseTag from '../../components/BaseTag.vue'
import { type Severity, type ValidationFinding, validatePublication } from './validationApi'

const props = defineProps<{
  pubId: number | null
  selectedPersonId?: string | null
}>()

const emit = defineEmits<{
  (e: 'locate-person', personId: string): void
}>()

const findings = ref<ValidationFinding[]>([])
const loading = ref(false)
const error = ref<string | null>(null)
const activeSeverity = ref<Severity | 'ALL'>('ALL')

const filteredFindings = computed(() => {
  if (activeSeverity.value === 'ALL') return findings.value
  return findings.value.filter(f => f.severity === activeSeverity.value)
})

const counts = computed(() => ({
  ERROR: findings.value.filter(f => f.severity === 'ERROR').length,
  WARNING: findings.value.filter(f => f.severity === 'WARNING').length,
  INFO: findings.value.filter(f => f.severity === 'INFO').length,
  total: findings.value.length,
}))

const isServerBacked = computed(() => Boolean(props.pubId))

const severityLabel: Record<Severity, string> = {
  ERROR: '错误',
  WARNING: '警告',
  INFO: '建议',
}

function severityVariant(severity: Severity): 'error' | 'warning' | 'info' {
  if (severity === 'ERROR') return 'error'
  if (severity === 'WARNING') return 'warning'
  return 'info'
}

function severityDotClass(severity: Severity): string {
  if (severity === 'ERROR') return 'bg-destructive'
  if (severity === 'WARNING') return 'bg-warning'
  return 'bg-info'
}

function severityAccentBorder(severity: Severity): string {
  if (severity === 'ERROR') return 'border-l-[3px] border-l-destructive'
  if (severity === 'WARNING') return 'border-l-[3px] border-l-warning'
  return 'border-l-[3px] border-l-info'
}

let validationLoadGeneration = 0

async function runValidation() {
  const myGeneration = ++validationLoadGeneration
  if (!props.pubId) {
    findings.value = []
    error.value = null
    loading.value = false
    return
  }
  loading.value = true
  error.value = null
  try {
    const result = await validatePublication(props.pubId)
    if (myGeneration !== validationLoadGeneration) return
    findings.value = result
  } catch (err: unknown) {
    if (myGeneration !== validationLoadGeneration) return
    error.value = err instanceof Error ? err.message : '校验失败'
  } finally {
    if (myGeneration === validationLoadGeneration) {
      loading.value = false
    }
  }
}

function locatePerson(personId: string | null) {
  if (personId) emit('locate-person', personId)
}

onMounted(runValidation)

watch(() => props.pubId, runValidation)
</script>

<template>
  <div class="validation-panel flex flex-col gap-4">
    <!-- 顶部工具条：分类筛选与刷新 -->
    <div class="flex flex-wrap items-center justify-between gap-2.5">
      <div class="inline-flex flex-wrap items-center rounded-lg bg-muted p-0.5">
        <button
          class="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md border-0 px-2.5 text-xs transition-colors"
          :class="
            activeSeverity === 'ALL'
              ? 'bg-card font-medium text-foreground shadow-2xs'
              : 'bg-transparent text-muted-foreground hover:text-foreground'
          "
          type="button"
          @click="activeSeverity = 'ALL'"
        >
          <span>全部</span>
          <span class="tabular-nums text-muted-foreground">{{ counts.total }}</span>
        </button>

        <button
          v-for="sev in (['ERROR', 'WARNING', 'INFO'] as Severity[])"
          :key="sev"
          class="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md border-0 px-2.5 text-xs transition-colors"
          :class="
            activeSeverity === sev
              ? 'bg-card font-medium text-foreground shadow-2xs'
              : 'bg-transparent text-muted-foreground hover:text-foreground'
          "
          type="button"
          @click="activeSeverity = activeSeverity === sev ? 'ALL' : sev"
        >
          <span class="size-1.5 rounded-full" :class="severityDotClass(sev)" />
          <span>{{ severityLabel[sev] }}</span>
          <span class="tabular-nums text-muted-foreground">{{ counts[sev] }}</span>
        </button>
      </div>

      <Button
        v-if="isServerBacked"
        type="button"
        size="sm"
        variant="outline"
        class="h-8 text-xs"
        :disabled="loading"
        title="重新校验数据"
        @click="runValidation"
      >
        <RefreshCw class="size-3.5" :class="{ 'animate-spin': loading }" />
        <span>{{ loading ? '校验中' : '重新校验' }}</span>
      </Button>
    </div>

    <!-- 错误提示 -->
    <Alert v-if="error" variant="destructive" class="rounded-lg">
      <AlertDescription>{{ error }}</AlertDescription>
    </Alert>

    <!-- 空状态 -->
    <div
      v-if="!loading && !error && counts.total === 0"
      class="flex flex-col items-center justify-center rounded-xl border border-border bg-muted/30 px-4 py-10 text-center"
    >
      <div
        class="mb-3 flex size-10 items-center justify-center rounded-lg border"
        :class="isServerBacked ? 'border-success/25 bg-success/10 text-success' : 'border-border bg-muted text-muted-foreground'"
      >
        <Info v-if="!isServerBacked" class="size-5" />
        <CheckCircle2 v-else class="size-5" />
      </div>
      <p class="m-0 mb-1 text-sm font-semibold text-foreground">
        {{ isServerBacked ? '数据校验通过' : '范本本地预览' }}
      </p>
      <span class="text-xs text-muted-foreground">
        {{ isServerBacked ? '未发现世系断层、生卒冲突或重名问题' : '范本为内置只读数据，暂不提供服务器端谱图校验' }}
      </span>
    </div>

    <!-- 发现列表 -->
    <ul
      v-if="filteredFindings.length > 0"
      class="vp-findings m-0 flex max-h-[420px] list-none flex-col gap-2 overflow-y-auto p-0 pr-1"
    >
      <li
        v-for="(finding, i) in filteredFindings"
        :key="finding.ruleId + '-' + i"
        class="flex items-start gap-3 rounded-xl border border-border bg-card px-3.5 py-3 transition-colors"
        :class="[
          severityAccentBorder(finding.severity),
          finding.personId ? 'cursor-pointer hover:bg-muted/40' : '',
        ]"
        @click="locatePerson(finding.personId)"
      >
        <BaseTag size="sm" :variant="severityVariant(finding.severity)">
          {{ severityLabel[finding.severity] }}
        </BaseTag>
        <div class="min-w-0 flex-1">
          <p class="m-0 text-xs font-medium leading-relaxed text-foreground">{{ finding.message }}</p>
          <p
            v-if="finding.suggestion"
            class="m-0 mt-1.5 flex items-baseline gap-1.5 text-xs leading-relaxed text-muted-foreground"
          >
            <BaseTag size="sm" variant="accent">建议</BaseTag>
            <span>{{ finding.suggestion }}</span>
          </p>
          <span class="mt-1.5 inline-block font-mono text-[10px] text-muted-foreground">
            {{ finding.ruleId }}
          </span>
        </div>
        <BaseButton
          v-if="finding.personId"
          size="sm"
          variant="ghost"
          title="在画布中定位此人"
          aria-label="在画布中定位此人"
          @click.stop="locatePerson(finding.personId)"
        >
          <Crosshair class="size-3.5" />
          <span>定位</span>
        </BaseButton>
      </li>
    </ul>

    <!-- 筛选后为空 -->
    <BaseEmptyState
      v-else-if="!loading && !error && counts.total > 0"
      size="sm"
      title="当前级别暂无问题"
    />
  </div>
</template>
