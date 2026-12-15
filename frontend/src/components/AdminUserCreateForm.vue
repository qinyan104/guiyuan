<script setup lang="ts">
import { ref } from 'vue'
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

function handleSubmit() {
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
        <Label for="create-nickname">真实姓名/昵称</Label>
        <Input id="create-nickname" v-model="nickname" type="text" placeholder="选填" />
      </div>
    </div>
    <div class="flex flex-col items-stretch justify-between gap-3.5 md:flex-row md:items-center">
      <div class="flex flex-wrap items-center gap-3 text-sm text-foreground">
        <span class="text-xs font-medium text-muted-foreground">分配角色：</span>
        <label class="inline-flex cursor-pointer items-center gap-1.5 leading-none">
          <input v-model="role" type="radio" value="USER" class="size-3.5 accent-primary" />
          <span>普通成员</span>
        </label>
        <label class="inline-flex cursor-pointer items-center gap-1.5 leading-none">
          <input v-model="role" type="radio" value="ADMIN" class="size-3.5 accent-primary" />
          <span>管理员</span>
        </label>
      </div>
      <div class="flex flex-col gap-2.5 md:flex-row">
        <BaseButton variant="ghost" @click="emit('cancel')">
          取消
        </BaseButton>
        <BaseButton variant="primary" type="submit" :disabled="props.creating">
          {{ props.creating ? '创建中...' : '确认创建' }}
        </BaseButton>
      </div>
    </div>
  </form>
</template>
