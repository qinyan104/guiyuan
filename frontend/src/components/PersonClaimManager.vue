<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { Check, Copy, RefreshCw } from 'lucide-vue-next'
import AppSelect from './AppSelect.vue'
import BaseButton from './BaseButton.vue'
import BaseTag from './BaseTag.vue'
import BaseEmptyState from './BaseEmptyState.vue'
import { Alert, AlertDescription } from '@/components/ui/alert'
import {
  approveClaim,
  createClaimInvite,
  listClaims,
  revokeClaim,
  type PersonClaimInviteItem,
  type PersonClaimItem,
} from '../api/claim'
import { getPublication } from '../api/publication'

interface PersonSelectOption {
  dbId: number
  name: string
}

const props = defineProps<{
  publicationId: number
}>()

const personSelectOptions = computed(() =>
  personOptions.value.map(opt => ({
    value: String(opt.dbId),
    label: opt.name,
  })),
)

const claims = ref<PersonClaimItem[]>([])
const personOptions = ref<PersonSelectOption[]>([])
const loading = ref(false)
const error = ref('')
const invitePersonDbId = ref('')
const latestInvite = ref<PersonClaimInviteItem | null>(null)

async function refresh() {
  loading.value = true
  error.value = ''
  try {
    claims.value = await listClaims(props.publicationId)
  } catch (err) {
    error.value = err instanceof Error ? err.message : '加载认领记录失败'
  } finally {
    loading.value = false
  }
}

async function loadPersonOptions() {
  try {
    const res = await getPublication(props.publicationId)
    const people = Object.values(res?.publication?.people ?? {})
    personOptions.value = people
      .filter((p): p is typeof p & { dbId: number } => typeof p.dbId === 'number' && p.dbId > 0 && !p.deceased)
      .map(p => ({ dbId: p.dbId, name: p.name }))
      .sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))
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
    error.value = err instanceof Error ? err.message : '生成认领码失败'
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
  error.value = ''
  try {
    await approveClaim(props.publicationId, claimId)
    await refresh()
  } catch (err) {
    error.value = err instanceof Error ? err.message : '审批失败'
  }
}

async function handleRevoke(claimId: number) {
  error.value = ''
  try {
    await revokeClaim(props.publicationId, claimId)
    await refresh()
  } catch (err) {
    error.value = err instanceof Error ? err.message : '解除认领失败'
  }
}

onMounted(() => {
  refresh()
  loadPersonOptions()
})
</script>

<template>
  <section class="mt-2 flex flex-col gap-3 border-t border-border pt-5">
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
        class="claim-input h-9 min-w-0 flex-1 rounded-md border border-input bg-card px-3 text-sm text-foreground outline-none placeholder:text-muted-foreground hover:border-ring/50 focus:border-ring focus:ring-2 focus:ring-ring/15"
        placeholder="输入人物 ID 生成 7 天认领码"
      />
      <BaseButton size="sm" variant="primary" @click="handleGenerateInvite">生成认领码</BaseButton>
    </div>

    <div
      v-if="latestInvite"
      class="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-muted/50 px-4 py-2.5 text-xs text-foreground"
    >
      <span>已为「{{ latestInvite.personName }}」生成认领码：</span>
      <strong class="rounded-md bg-background px-2 py-0.5 font-mono font-semibold">{{ latestInvite.code }}</strong>
      <BaseButton size="sm" variant="secondary" @click="copyInviteLink(latestInvite.code)">
        <Check v-if="copiedLink" class="size-3.5" />
        <Copy v-else class="size-3.5" />
        <span>{{ copiedLink ? '已复制链接' : '复制认领链接' }}</span>
      </BaseButton>
    </div>

    <Alert v-if="error" variant="destructive" class="rounded-xl">
      <AlertDescription>{{ error }}</AlertDescription>
    </Alert>

    <BaseEmptyState v-if="claims.length === 0 && !loading" size="sm" title="暂无人物认领记录" />

    <ul v-else class="m-0 flex list-none flex-col gap-2 p-0">
      <li
        v-for="item in claims"
        :key="item.id"
        class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-3.5 py-2.5"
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
          <BaseTag size="sm">{{ item.status }}</BaseTag>
          <BaseButton
            v-if="item.status === 'PENDING'"
            size="sm"
            variant="primary"
            @click="handleApprove(item.id)"
          >
            批准
          </BaseButton>
          <BaseButton
            v-if="item.status !== 'REVOKED'"
            size="sm"
            variant="danger"
            @click="handleRevoke(item.id)"
          >
            解除
          </BaseButton>
        </div>
      </li>
    </ul>
  </section>
</template>
