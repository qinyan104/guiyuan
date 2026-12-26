<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { Check, Copy, RefreshCw } from 'lucide-vue-next'
import AppSelect from './AppSelect.vue'
import BaseButton from './BaseButton.vue'
import BaseTag from './BaseTag.vue'
import BaseEmptyState from './BaseEmptyState.vue'
import ConfirmDialog from './ConfirmDialog.vue'
import { Alert, AlertDescription } from '@/components/ui/alert'
import {
  approveClaim,
  createClaimInvite,
  listClaims,
  revokeClaim,
  type PersonClaimInviteItem,
  type PersonClaimItem,
} from '../api/claim'
import { getUserErrorMessage } from '../api/http'
import { getPublication } from '../api/publication'
import { resolvePersonYear } from '../lib/dateUtils'
import { computeGenerationMap } from '../lib/generationMap'
import { isPersonDeceased } from '../lib/personStatus'

interface PersonSelectOption {
  dbId: number
  label: string
}

const props = withDefaults(
  defineProps<{
    publicationId: number
    embedded?: boolean
  }>(),
  { embedded: false },
)

const personSelectOptions = computed(() =>
  personOptions.value.map(opt => ({
    value: String(opt.dbId),
    label: opt.label,
  })),
)

const claims = ref<PersonClaimItem[]>([])
const personOptions = ref<PersonSelectOption[]>([])
const loading = ref(false)
const processing = ref(false)
const error = ref('')
const invitePersonDbId = ref('')
const latestInvite = ref<PersonClaimInviteItem | null>(null)
const revokeTarget = ref<PersonClaimItem | null>(null)
const showRevokeConfirm = ref(false)

function claimStatusLabel(status: string): string {
  const upper = (status || '').toUpperCase()
  if (upper === 'ACTIVE' || upper === 'APPROVED') return '已生效'
  if (upper === 'PENDING') return '待审核'
  if (upper === 'REVOKED') return '已解除'
  return status
}

function claimStatusVariant(status: string): 'success' | 'warning' | 'neutral' {
  const upper = (status || '').toUpperCase()
  if (upper === 'ACTIVE' || upper === 'APPROVED') return 'success'
  if (upper === 'PENDING') return 'warning'
  return 'neutral'
}

async function refresh() {
  loading.value = true
  error.value = ''
  try {
    claims.value = await listClaims(props.publicationId)
  } catch (err) {
    error.value = getUserErrorMessage(err, '加载认领记录失败')
  } finally {
    loading.value = false
  }
}

async function loadPersonOptions() {
  try {
    const res = await getPublication(props.publicationId)
    const pub = res?.publication
    if (!pub) {
      personOptions.value = []
      return
    }
    const genMap = computeGenerationMap(pub)
    const people = Object.values(pub.people ?? {})
    const alivePeople = people.filter(
      (p): p is typeof p & { dbId: number } =>
        typeof p.dbId === 'number' && p.dbId > 0 && !isPersonDeceased(p),
    )

    // 统计重名以便在下拉选项中补充世代/生年区分
    const nameCounts = new Map<string, number>()
    for (const p of alivePeople) {
      nameCounts.set(p.name, (nameCounts.get(p.name) ?? 0) + 1)
    }

    personOptions.value = alivePeople
      .map(p => {
        const gen = genMap.get(p.id)
        const birthYear = resolvePersonYear(p.birthYear, p.birth)
        const hints: string[] = []
        if (gen !== undefined) hints.push(`第${gen}世`)
        if (birthYear !== null) hints.push(`${birthYear}生`)
        const suffix = hints.length > 0 && ((nameCounts.get(p.name) ?? 0) > 1 || gen !== undefined)
          ? `（${hints.join(' · ')}）`
          : ''
        return {
          dbId: p.dbId,
          label: `${p.name}${suffix}`,
        }
      })
      .sort((a, b) => a.label.localeCompare(b.label, 'zh-CN'))
  } catch {
    personOptions.value = []
  }
}

async function handleGenerateInvite() {
  const personDbId = Number(invitePersonDbId.value)
  if (!Number.isInteger(personDbId) || personDbId <= 0) {
    error.value = '请选择或输入要邀请的人物'
    return
  }
  error.value = ''
  try {
    latestInvite.value = await createClaimInvite(props.publicationId, personDbId)
    invitePersonDbId.value = ''
  } catch (err) {
    error.value = getUserErrorMessage(err, '生成认领码失败')
  }
}

const copiedLink = ref(false)

async function copyInviteLink(code: string) {
  const url = `${window.location.origin}/register?claimCode=${encodeURIComponent(code)}`
  try {
    await navigator.clipboard.writeText(url)
    copiedLink.value = true
    setTimeout(() => {
      copiedLink.value = false
    }, 2000)
  } catch {
    error.value = `请手动复制认领链接：${url}`
  }
}

async function handleApprove(claimId: number) {
  if (processing.value) return
  processing.value = true
  error.value = ''
  try {
    await approveClaim(props.publicationId, claimId)
    await refresh()
  } catch (err) {
    error.value = getUserErrorMessage(err, '审批失败')
  } finally {
    processing.value = false
  }
}

function requestRevoke(item: PersonClaimItem) {
  revokeTarget.value = item
  showRevokeConfirm.value = true
}

async function confirmRevoke() {
  if (!revokeTarget.value || processing.value) return
  processing.value = true
  error.value = ''
  try {
    await revokeClaim(props.publicationId, revokeTarget.value.id)
    showRevokeConfirm.value = false
    revokeTarget.value = null
    await refresh()
  } catch (err) {
    error.value = getUserErrorMessage(err, '解除认领失败')
  } finally {
    processing.value = false
  }
}

watch(
  () => props.publicationId,
  () => {
    latestInvite.value = null
    invitePersonDbId.value = ''
    revokeTarget.value = null
    showRevokeConfirm.value = false
    refresh()
    loadPersonOptions()
  },
)

onMounted(() => {
  refresh()
  loadPersonOptions()
})
</script>

<template>
  <section :class="embedded ? 'flex flex-col gap-4' : 'mt-2 flex flex-col gap-4 border-t border-border pt-5'">
    <div class="flex items-start justify-between gap-3">
      <div>
        <h4 class="m-0 text-sm font-semibold text-foreground">人物认领与邀请</h4>
        <p class="m-0 mt-1 text-xs text-muted-foreground">
          族人使用统一账号按需认领节点；认领后可代为提交本人及直系亲属的修订审核。
        </p>
      </div>
      <BaseButton size="sm" variant="secondary" :disabled="loading" @click="refresh">
        <RefreshCw class="size-3.5" :class="{ 'animate-spin': loading }" />
        <span>刷新</span>
      </BaseButton>
    </div>

    <div class="claim-invite-bar flex items-center gap-2">
      <AppSelect
        v-if="personSelectOptions.length"
        v-model="invitePersonDbId"
        class="min-w-0 flex-1"
        :options="personSelectOptions"
        searchable
        searchPlaceholder="输入姓名筛选在世人物..."
        placeholder="选择要生成认领码的在世人物..."
      />
      <input
        v-else
        v-model="invitePersonDbId"
        data-plain
        type="number"
        min="1"
        class="claim-input tone-focus h-9 min-w-0 flex-1 rounded-md border border-input bg-card px-3 text-sm text-foreground outline-none placeholder:text-muted-foreground hover:border-ring/50 focus:border-ring"
        placeholder="输入人物 ID 生成 7 天认领码"
      />
      <BaseButton size="sm" variant="primary" @click="handleGenerateInvite">生成认领码</BaseButton>
    </div>

    <div
      v-if="latestInvite"
      class="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted/40 px-4 py-2.5 text-xs text-foreground"
    >
      <span>已为「{{ latestInvite.personName }}」生成认领码：</span>
      <strong class="rounded-md bg-background px-2 py-0.5 font-mono font-semibold">{{ latestInvite.code }}</strong>
      <BaseButton size="sm" variant="secondary" @click="copyInviteLink(latestInvite.code)">
        <Check v-if="copiedLink" class="size-3.5" />
        <Copy v-else class="size-3.5" />
        <span>{{ copiedLink ? '已复制链接' : '复制认领链接' }}</span>
      </BaseButton>
    </div>

    <Alert v-if="error" variant="destructive" class="rounded-lg">
      <AlertDescription>{{ error }}</AlertDescription>
    </Alert>

    <BaseEmptyState v-if="claims.length === 0 && !loading" size="sm" title="暂无人物认领记录" />

    <ul v-else class="m-0 flex list-none flex-col divide-y divide-border overflow-hidden rounded-lg border border-border p-0">
      <li
        v-for="item in claims"
        :key="item.id"
        class="flex flex-wrap items-center justify-between gap-3 bg-card px-4 py-3"
      >
        <div class="flex flex-col gap-0.5 text-sm">
          <strong class="font-semibold text-foreground">{{ item.personName }}</strong>
          <span class="text-xs text-muted-foreground">
            认领人：{{ item.nickname || item.username || `用户 #${item.userId}` }}
          </span>
          <span v-if="item.verifyNote" class="text-xs text-muted-foreground">
            说明：{{ item.verifyNote }}
          </span>
        </div>
        <div class="claim-item-actions flex items-center gap-1.5">
          <BaseTag size="sm" pill :variant="claimStatusVariant(item.status)">
            {{ claimStatusLabel(item.status) }}
          </BaseTag>
          <BaseButton
            v-if="item.status === 'PENDING'"
            size="sm"
            variant="primary"
            :disabled="processing"
            @click="handleApprove(item.id)"
          >
            批准
          </BaseButton>
          <BaseButton
            v-if="item.status !== 'REVOKED'"
            size="sm"
            variant="danger"
            :disabled="processing"
            @click="requestRevoke(item)"
          >
            解除
          </BaseButton>
        </div>
      </li>
    </ul>

    <ConfirmDialog
      v-model="showRevokeConfirm"
      title="确认解除认领"
      :message="revokeTarget ? `确认解除「${revokeTarget.nickname || revokeTarget.username || '该用户'}」对「${revokeTarget.personName}」的认领关系吗？` : ''"
      confirmLabel="确认解除"
      tone="danger"
      @confirm="confirmRevoke"
    />
  </section>
</template>
