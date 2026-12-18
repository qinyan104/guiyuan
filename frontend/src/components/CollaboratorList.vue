<script setup lang="ts">
import { Loader2, Lock, Star, Trash2 } from 'lucide-vue-next'
import AppSelect from './AppSelect.vue'
import BaseEmptyState from './BaseEmptyState.vue'
import type { AccessRecord } from '../api/accessManage'
import { parseRedactionProfile } from '../features/collaboration/useCollaborators'
import BaseButton from './BaseButton.vue'
import BaseTag from './BaseTag.vue'

defineProps<{
  records: AccessRecord[]
  loading: boolean
}>()

defineEmits<{
  (event: 'role-change', record: AccessRecord, role: 'EDITOR' | 'VIEWER'): void
  (event: 'profile-change', record: AccessRecord, field: string, value: string): void
  (event: 'remove', record: AccessRecord): void
}>()

function avatarLetter(name: string | undefined): string {
  return name && name.length > 0 ? name.charAt(0).toUpperCase() : '?'
}

function avatarClass(role: string): string {
  if (role === 'OWNER') return 'bg-primary text-primary-foreground'
  if (role === 'EDITOR') return 'bg-foreground/85 text-background'
  return 'bg-muted text-foreground'
}

function parseProfile(profileStr?: string) {
  return parseRedactionProfile(profileStr)
}
</script>

<template>
  <section class="flex flex-col gap-3">
    <div class="flex items-center justify-between">
      <h4 class="m-0 text-sm font-semibold text-foreground">协作者 ({{ records.length }})</h4>
    </div>

    <div v-if="loading" class="flex flex-col items-center justify-center gap-2.5 py-8 text-xs text-muted-foreground">
      <Loader2 class="size-5 animate-spin text-primary" />
      <span>加载中...</span>
    </div>

    <BaseEmptyState
      v-else-if="records.length === 0"
      icon="users"
      size="sm"
      title="暂无协作者"
      description="在上方搜索并邀请他人。"
    />

    <div v-else class="flex flex-col gap-2">
      <div
        v-for="record in records"
        :key="record.id"
        class="user-card rounded-xl border border-border bg-card px-4 py-3.5 transition-colors hover:border-foreground/20"
      >
        <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div class="flex min-w-0 items-center gap-3">
            <span
              class="flex size-10 shrink-0 items-center justify-center rounded-full text-sm font-semibold"
              :class="avatarClass(record.role)"
            >
              {{ avatarLetter(record.nickname) }}
            </span>
            <div class="flex min-w-0 flex-col">
              <span class="truncate text-sm font-medium text-foreground">{{ record.nickname }}</span>
              <span class="truncate text-xs text-muted-foreground">@{{ record.username }}</span>
            </div>
          </div>

          <div class="flex shrink-0 items-center gap-2">
            <template v-if="record.role === 'OWNER'">
              <BaseTag variant="accent" size="lg" pill>
                <Star class="mr-1 size-3 fill-current" />
                所有者
              </BaseTag>
            </template>
            <template v-else>
              <AppSelect
                variant="inline"
                :modelValue="record.role"
                :options="[{ value: 'EDITOR', label: '编辑者' }, { value: 'VIEWER', label: '浏览者' }]"
                @change="(v: string) => $emit('role-change', record, v as 'EDITOR' | 'VIEWER')"
              />
              <BaseButton
                variant="ghost"
                size="sm"
                class="remove-btn text-destructive hover:bg-destructive/10 hover:text-destructive"
                title="移除协作者"
                aria-label="移除协作者"
                @click="$emit('remove', record)"
              >
                <Trash2 class="size-4" />
              </BaseButton>
            </template>
          </div>
        </div>

        <div
          v-if="record.role === 'VIEWER'"
          class="mt-3.5 rounded-xl border border-border bg-muted/40 p-3.5"
        >
          <div class="mb-2.5 flex items-center gap-1.5 text-xs font-medium text-foreground">
            <Lock class="size-3 text-muted-foreground" />
            <span>隐私脱敏</span>
          </div>
          <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label class="flex flex-col gap-1.5">
              <span class="text-[11px] font-medium text-muted-foreground">生卒日期</span>
              <AppSelect
                variant="privacy"
                :modelValue="parseProfile(record.redactionProfile).dates"
                :options="[{ value: 'NONE', label: '公开' }, { value: 'LIVING', label: '隐藏在世' }, { value: 'ALL', label: '全部隐藏' }]"
                @change="(v: string) => $emit('profile-change', record, 'dates', v)"
              />
            </label>
            <label class="flex flex-col gap-1.5">
              <span class="text-[11px] font-medium text-muted-foreground">个人简介</span>
              <AppSelect
                variant="privacy"
                :modelValue="parseProfile(record.redactionProfile).note"
                :options="[{ value: 'NONE', label: '公开' }, { value: 'LIVING', label: '隐藏在世' }, { value: 'ALL', label: '全部隐藏' }]"
                @change="(v: string) => $emit('profile-change', record, 'note', v)"
              />
            </label>
            <label class="flex flex-col gap-1.5">
              <span class="text-[11px] font-medium text-muted-foreground">照片</span>
              <AppSelect
                variant="privacy"
                :modelValue="parseProfile(record.redactionProfile).photo"
                :options="[{ value: 'NONE', label: '公开' }, { value: 'LIVING', label: '隐藏在世' }, { value: 'ALL', label: '全部隐藏' }]"
                @change="(v: string) => $emit('profile-change', record, 'photo', v)"
              />
            </label>
            <label class="flex flex-col gap-1.5">
              <span class="text-[11px] font-medium text-muted-foreground">姓名</span>
              <AppSelect
                variant="privacy"
                :modelValue="parseProfile(record.redactionProfile).name"
                :options="[{ value: 'NONE', label: '公开' }, { value: 'MASK', label: '在世打码' }, { value: 'LIVING', label: '隐藏在世' }, { value: 'ALL', label: '全部隐藏' }]"
                @change="(v: string) => $emit('profile-change', record, 'name', v)"
              />
            </label>
            <label class="flex flex-col gap-1.5">
              <span class="text-[11px] font-medium text-muted-foreground">性别</span>
              <AppSelect
                variant="privacy"
                :modelValue="parseProfile(record.redactionProfile).gender"
                :options="[{ value: 'NONE', label: '公开' }, { value: 'LIVING', label: '隐藏在世' }, { value: 'ALL', label: '全部隐藏' }]"
                @change="(v: string) => $emit('profile-change', record, 'gender', v)"
              />
            </label>
            <label class="flex flex-col gap-1.5">
              <span class="text-[11px] font-medium text-muted-foreground">宗族</span>
              <AppSelect
                variant="privacy"
                :modelValue="parseProfile(record.redactionProfile).clan"
                :options="[{ value: 'NONE', label: '公开' }, { value: 'LIVING', label: '隐藏在世' }, { value: 'ALL', label: '全部隐藏' }]"
                @change="(v: string) => $emit('profile-change', record, 'clan', v)"
              />
            </label>
            <label class="flex flex-col gap-1.5">
              <span class="text-[11px] font-medium text-muted-foreground">字辈</span>
              <AppSelect
                variant="privacy"
                :modelValue="parseProfile(record.redactionProfile).titleName"
                :options="[{ value: 'NONE', label: '公开' }, { value: 'LIVING', label: '隐藏在世' }, { value: 'ALL', label: '全部隐藏' }]"
                @change="(v: string) => $emit('profile-change', record, 'titleName', v)"
              />
            </label>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
