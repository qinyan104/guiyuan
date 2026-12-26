<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ArrowLeft, KeyRound } from 'lucide-vue-next'
import { redeemClaimInvite } from '../api/claim'
import { getUserErrorMessage } from '../api/http'
import BaseButton from '../components/BaseButton.vue'
import PersonClaimManager from '../components/PersonClaimManager.vue'
import PoeticHeader from '../components/PoeticHeader.vue'
import { usePublicationShell } from '../composables/usePublicationShell'
import { Input } from '@/components/ui/input'
import { Alert, AlertDescription } from '@/components/ui/alert'

const route = useRoute()
const router = useRouter()
const inPublicationShell = Boolean(usePublicationShell())

const pubId = computed(() => Number(route.params.pubId))
const redeemCode = ref('')
const redeeming = ref(false)
const redeemFeedback = ref('')
const redeemError = ref('')

async function handleRedeem() {
  redeemError.value = ''
  redeemFeedback.value = ''
  const code = redeemCode.value.trim()
  if (!code) {
    redeemError.value = '请输入认领码'
    return
  }
  redeeming.value = true
  try {
    const res = await redeemClaimInvite(code)
    redeemFeedback.value = `已成功认领「${res.personName}」`
    redeemCode.value = ''
  } catch (err) {
    redeemError.value = getUserErrorMessage(err, '兑换失败，请检查认领码是否有效或已过期')
  } finally {
    redeeming.value = false
  }
}
</script>

<template>
  <main class="flex w-full flex-col gap-5 pb-12 text-foreground">
    <PoeticHeader
      title="人物认领"
      subtitle="为在世族人生成 7 天有效认领码，并审核族人提交的节点认领申请"
    >
      <template v-if="!inPublicationShell" #extra>
        <BaseButton variant="secondary" size="sm" @click="router.back()">
          <ArrowLeft class="size-3.5" />
          <span>返回</span>
        </BaseButton>
      </template>
    </PoeticHeader>

    <!-- 主功能区：生成认领码 + 管理认领记录 -->
    <section v-if="Number.isFinite(pubId) && pubId > 0" class="rounded-xl border border-border bg-card p-5">
      <PersonClaimManager :publicationId="pubId" embedded />
    </section>

    <!-- 次要功能区：手动输入认领码绑定本人节点 -->
    <section class="flex flex-col gap-3 rounded-xl border border-border bg-card p-5">
      <div class="flex items-center gap-2">
        <KeyRound class="size-4 text-muted-foreground" />
        <h3 class="m-0 text-sm font-semibold text-foreground">兑换认领码</h3>
        <span class="text-xs text-muted-foreground">输入已有认领码，直接将当前账号绑定到对应族人节点</span>
      </div>

      <form class="flex flex-wrap items-center gap-2.5" @submit.prevent="handleRedeem">
        <Input
          v-model="redeemCode"
          type="text"
          placeholder="输入 8 位认领码..."
          class="min-w-0 flex-1 sm:max-w-sm"
        />
        <BaseButton variant="secondary" size="sm" type="submit" :disabled="redeeming">
          {{ redeeming ? '兑换中...' : '兑换认领码' }}
        </BaseButton>
      </form>

      <Alert v-if="redeemFeedback" class="rounded-lg">
        <AlertDescription>{{ redeemFeedback }}</AlertDescription>
      </Alert>
      <Alert v-if="redeemError" variant="destructive" class="rounded-lg">
        <AlertDescription>{{ redeemError }}</AlertDescription>
      </Alert>
    </section>
  </main>
</template>
