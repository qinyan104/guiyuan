<script setup lang="ts">
import { computed, ref } from 'vue'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import BaseButton from './BaseButton.vue'

type CreateUserPayload = {
  username: string
  password: string
  nickname?: string
  role: 'ADMIN' | 'USER'
}

const props = withDefaults(
  defineProps<{
    creating?: boolean
  }>(),
  {
    creating: false,
  },
)

const emit = defineEmits<{
  submit: [payload: CreateUserPayload]
  cancel: []
}>()

const username = ref('')
const password = ref('')
const nickname = ref('')
const role = ref<'ADMIN' | 'USER'>('USER')

const canSubmit = computed(() => Boolean(username.value.trim() && password.value.trim()) && !props.creating)

function handleSubmit() {
  if (!canSubmit.value) return
  emit('submit', {
    username: username.value.trim(),
    password: password.value.trim(),
    nickname: nickname.value.trim() || undefined,
    role: role.value,
  })
}
</script>

<template>
  <form class="create-form flex flex-col gap-5" @submit.prevent="handleSubmit">
    <div class="grid grid-cols-1 gap-4 md:grid-cols-3">
      <div class="flex flex-col gap-1.5">
        <Label for="create-username">用户名</Label>
        <Input id="create-username" v-model="username" type="text" placeholder="输入登录账号" />
      </div>
      <div class="flex flex-col gap-1.5">
        <Label for="create-password">初始密码</Label>
        <Input id="create-password" v-model="password" type="password" placeholder="设置初始密码" />
      </div>
      <div class="flex flex-col gap-1.5">
        <Label for="create-nickname">真实姓名 / 昵称</Label>
        <Input id="create-nickname" v-model="nickname" type="text" placeholder="选填" />
      </div>
    </div>

    <div class="flex flex-col items-stretch justify-between gap-3.5 border-t border-border pt-4 md:flex-row md:items-center">
      <div class="flex items-center gap-2.5">
        <span class="text-xs font-medium text-muted-foreground">分配角色</span>
        <div class="inline-flex rounded-lg bg-muted p-0.5" role="radiogroup" aria-label="分配角色">
          <button
            type="button"
            role="radio"
            :aria-checked="role === 'USER'"
            class="cursor-pointer rounded-md border-0 px-2.5 py-1 text-xs transition-colors"
            :class="
              role === 'USER'
                ? 'bg-background font-semibold text-foreground shadow-xs'
                : 'bg-transparent font-medium text-muted-foreground hover:text-foreground'
            "
            @click="role = 'USER'"
          >
            普通成员
          </button>
          <button
            type="button"
            role="radio"
            :aria-checked="role === 'ADMIN'"
            class="cursor-pointer rounded-md border-0 px-2.5 py-1 text-xs transition-colors"
            :class="
              role === 'ADMIN'
                ? 'bg-background font-semibold text-foreground shadow-xs'
                : 'bg-transparent font-medium text-muted-foreground hover:text-foreground'
            "
            @click="role = 'ADMIN'"
          >
            管理员
          </button>
        </div>
      </div>

      <div class="flex flex-col gap-2 md:flex-row">
        <BaseButton variant="ghost" @click="emit('cancel')">
          取消
        </BaseButton>
        <BaseButton variant="primary" type="submit" :disabled="!canSubmit">
          {{ props.creating ? '创建中...' : '确认创建' }}
        </BaseButton>
      </div>
    </div>
  </form>
</template>
