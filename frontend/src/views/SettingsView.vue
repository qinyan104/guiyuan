<script setup lang="ts">
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { isDesktopMode } from '../api/desktopMode'
import AccountSettingsPanel from '../components/AccountSettingsPanel.vue'
</script>

<template>
  <div class="mx-auto w-full max-w-[520px] py-4">
    <Card class="gap-0 overflow-hidden py-0">
      <CardHeader class="border-b border-border py-4">
        <CardTitle class="font-sans text-base font-semibold text-foreground">
          {{ isDesktopMode() ? '本地数据维护' : '账户设置' }}
        </CardTitle>
        <CardDescription class="mt-0.5 text-xs">
          {{ isDesktopMode() ? '导出或还原本地完整备份（含数据库与全部照片）。' : '管理个人资料、登录密码与系统数据维护。' }}
        </CardDescription>
      </CardHeader>
      <CardContent class="py-5">
        <AccountSettingsPanel />
      </CardContent>
    </Card>
  </div>
</template>
