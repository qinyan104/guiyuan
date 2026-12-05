<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { redeemClaimInvite } from '../api/claim'
import PersonClaimManager from '../components/PersonClaimManager.vue'

const route = useRoute()
const router = useRouter()

const pubId = computed(() => Number(route.params.pubId))
const redeemCode = ref('')
const redeemFeedback = ref('')
const redeemError = ref('')

async function handleRedeem() {
  redeemError.value = ''
  redeemFeedback.value = ''
  if (!redeemCode.value.trim()) {
    redeemError.value = '请输入认领码'
    return
  }
  try {
    const res = await redeemClaimInvite(redeemCode.value.trim())
    redeemFeedback.value = `已成功认领「${res.personName}」`
    redeemCode.value = ''
  } catch (err) {
    redeemError.value = err instanceof Error ? err.message : '兑换失败'
  }
}
</script>

<template>
  <main class="claims-page">
    <header class="claims-header">
      <button type="button" class="back-btn" @click="router.back()">← 返回</button>
      <h1>人物认领管理</h1>
    </header>

    <section class="redeem-box">
      <input v-model="redeemCode" type="text" placeholder="输入认领码直接绑定本人节点" class="redeem-input" />
      <button type="button" class="redeem-btn" @click="handleRedeem">兑换认领码</button>
    </section>
    <p v-if="redeemFeedback" class="feedback-ok">{{ redeemFeedback }}</p>
    <p v-if="redeemError" class="feedback-err">{{ redeemError }}</p>

    <PersonClaimManager v-if="Number.isFinite(pubId) && pubId > 0" :publicationId="pubId" />
  </main>
</template>

<style scoped>
.claims-page {
  max-width: 840px;
  margin: 0 auto;
  padding: 24px 20px;
}

.claims-header {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 16px;
}

.claims-header h1 {
  margin: 0;
  font-size: var(--text-title-20);
}

.back-btn {
  padding: 6px 12px;
  border-radius: var(--radius-md);
  border: 1px solid var(--color-card-stroke);
  background: var(--color-panel-bg);
  cursor: pointer;
}

.redeem-box {
  display: flex;
  gap: 8px;
  margin-bottom: 8px;
}

.redeem-input {
  flex: 1;
  padding: 8px 12px;
  border-radius: var(--radius-md);
  border: 1px solid var(--color-card-stroke);
  background: var(--color-panel-bg);
}

.redeem-btn {
  padding: 8px 14px;
  border-radius: var(--radius-md);
  border: 1px solid var(--color-accent);
  background: var(--color-accent-muted);
  color: var(--color-accent);
  cursor: pointer;
}

.feedback-ok {
  color: var(--color-accent);
  font-size: var(--text-copy-13);
}

.feedback-err {
  color: var(--color-error);
  font-size: var(--text-copy-13);
}
</style>
