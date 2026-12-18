<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ArrowLeft } from 'lucide-vue-next'
import { redeemClaimInvite } from '../api/claim'
import BaseButton from '../components/BaseButton.vue'
import PersonClaimManager from '../components/PersonClaimManager.vue'
import PoeticHeader from '../components/PoeticHeader.vue'
import { Input } from '@/components/ui/input'
import { Alert, AlertDescription } from '@/components/ui/alert'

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
  <main class="mx-auto flex w-full max-w-[840px] flex-col gap-5 text-foreground">
    <PoeticHeader title="人物认领管理">
      <template #extra>
        <BaseButton variant="secondary" size="sm" @click="router.back()">
          <ArrowLeft class="size-3.5" />
          <span>返回</span>
        </BaseButton>
      </template>
    </PoeticHeader>

    <section class="flex flex-col gap-3 rounded-xl border border-border bg-card p-5">
      <div class="flex flex-wrap items-center gap-2.5">
        <Input
          v-model="redeemCode"
          type="text"
          placeholder="输入认领码直接绑定本人节点"
          class="min-w-0 flex-1"
        />
        <BaseButton variant="primary" @click="handleRedeem">兑换认领码</BaseButton>
      </div>

      <Alert v-if="redeemFeedback" class="rounded-xl">
        <AlertDescription>{{ redeemFeedback }}</AlertDescription>
      </Alert>
      <Alert v-if="redeemError" variant="destructive" class="rounded-xl">
        <AlertDescription>{{ redeemError }}</AlertDescription>
      </Alert>
    </section>

    <div v-if="Number.isFinite(pubId) && pubId > 0" class="rounded-xl border border-border bg-card p-5">
      <PersonClaimManager :publicationId="pubId" />
    </div>
  </main>
</template>
