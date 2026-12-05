<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import AppSelect from './AppSelect.vue'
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
  <section class="claim-manager">
    <div class="claim-head">
      <div>
        <h4 class="claim-title">人物认领与邀请</h4>
        <p class="claim-sub">族人使用统一账号按需认领节点；认领后可代为提交本人及直系亲属的修订审核。</p>
      </div>
      <button type="button" class="claim-btn" :disabled="loading" @click="refresh">刷新</button>
    </div>

    <div class="claim-invite-bar">
      <AppSelect
        v-if="personSelectOptions.length"
        v-model="invitePersonDbId"
        class="claim-select"
        :options="personSelectOptions"
        searchable
        searchPlaceholder="输入姓名筛选在世人物..."
        placeholder="选择要生成认领码的在世人物..."
      />
      <input
        v-else
        v-model="invitePersonDbId"
        type="number"
        min="1"
        class="claim-input"
        placeholder="输入人物 ID 生成 7 天认领码"
      />
      <button type="button" class="claim-btn claim-btn--primary" @click="handleGenerateInvite">生成认领码</button>
    </div>

    <div v-if="latestInvite" class="claim-invite-banner">
      <span>已为「{{ latestInvite.personName }}」生成认领码：</span>
      <strong>{{ latestInvite.code }}</strong>
      <button type="button" class="claim-btn" @click="copyInviteLink(latestInvite.code)">
        {{ copiedLink ? '已复制链接' : '复制认领链接' }}
      </button>
    </div>

    <p v-if="error" class="claim-error">{{ error }}</p>

    <div v-if="claims.length === 0 && !loading" class="claim-empty">暂无人物认领记录</div>

    <ul v-else class="claim-list">
      <li v-for="item in claims" :key="item.id" class="claim-item">
        <div class="claim-item-main">
          <strong>{{ item.personName }}</strong>
          <span class="claim-meta">认领人：{{ item.nickname || item.username || `用户 #${item.userId}` }}</span>
          <span v-if="item.verifyNote" class="claim-note">说明：{{ item.verifyNote }}</span>
        </div>
        <div class="claim-item-actions">
          <span class="claim-status" :class="`is-${item.status.toLowerCase()}`">{{ item.status }}</span>
          <button
            v-if="item.status === 'PENDING'"
            type="button"
            class="claim-btn claim-btn--primary"
            @click="handleApprove(item.id)"
          >
            批准
          </button>
          <button
            v-if="item.status !== 'REVOKED'"
            type="button"
            class="claim-btn claim-btn--danger"
            @click="handleRevoke(item.id)"
          >
            解除
          </button>
        </div>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.claim-manager {
  margin-top: 16px;
  padding-top: 16px;
  border-top: 1px solid var(--color-card-stroke);
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.claim-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
}

.claim-title {
  margin: 0;
  font-size: var(--text-copy-14);
  font-weight: 600;
}

.claim-sub {
  margin: 4px 0 0;
  font-size: var(--text-label-12);
  color: var(--color-neutral-6);
}

.claim-invite-bar {
  display: flex;
  align-items: center;
  gap: 8px;
}

.claim-select {
  flex: 1;
  min-width: 0;
}

.claim-input {
  flex: 1;
  padding: 6px 10px;
  border-radius: var(--radius-md);
  border: 1px solid var(--color-card-stroke);
  background: var(--color-panel-bg);
}

.claim-invite-banner {
  padding: 8px 12px;
  border-radius: var(--radius-md);
  background: var(--color-accent-muted);
  font-size: var(--text-copy-13);
}

.claim-error {
  margin: 0;
  font-size: var(--text-label-12);
  color: var(--color-error);
}

.claim-empty {
  font-size: 12.5px;
  color: var(--color-neutral-6);
}

.claim-list {
  list-style: none;
  padding: 0;
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.claim-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  padding: 8px 10px;
  border: 1px solid var(--color-card-stroke);
  border-radius: var(--radius-md);
}

.claim-item-main {
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: var(--text-copy-13);
}

.claim-meta,
.claim-note {
  font-size: var(--text-label-12);
  color: var(--color-neutral-6);
}

.claim-item-actions {
  display: flex;
  align-items: center;
  gap: 6px;
}

.claim-status {
  font-size: 11px;
  padding: 2px 6px;
  border-radius: var(--radius-sm);
  background: var(--color-neutral-2);
}

.claim-btn {
  font-size: var(--text-label-12);
  padding: 4px 10px;
  border-radius: var(--radius-md);
  border: 1px solid var(--color-card-stroke);
  background: var(--color-panel-bg);
  cursor: pointer;
}

.claim-btn--primary {
  border-color: var(--color-accent);
  color: var(--color-accent);
}

.claim-btn--danger {
  color: var(--color-error);
}
</style>
