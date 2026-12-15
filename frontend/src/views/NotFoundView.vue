<script setup lang="ts">
import { Badge } from '@/components/ui/badge'
import BrandMark from '../components/BrandMark.vue'
import DarkModeToggle from '../components/DarkModeToggle.vue'
</script>

<template>
  <div class="flex min-h-dvh flex-col bg-background text-foreground">
    <header class="flex h-14 shrink-0 items-center justify-between px-5 sm:px-8">
      <router-link
        to="/"
        class="inline-flex items-center gap-2 text-sm font-semibold tracking-tight text-foreground no-underline transition-opacity hover:opacity-80"
      >
        <BrandMark size="sm" />
        <span>归源</span>
      </router-link>
      <DarkModeToggle />
    </header>

    <main class="flex flex-1 items-center justify-center px-4 py-8">
      <div class="w-full max-w-[440px] rounded-xl border border-border bg-card p-6 shadow-xs sm:p-8">
        <Badge variant="secondary" size="sm" class="mb-3 font-mono">404</Badge>
        <h1 class="m-0 mb-2 text-2xl font-semibold tracking-tight text-foreground">
          页面未找到
        </h1>
        <p class="m-0 text-sm leading-relaxed text-muted-foreground">
          您访问的链接可能已变更或不存在，可以返回首页或前往登录继续操作。
        </p>
        <div class="mt-6 flex flex-wrap gap-2.5">
          <router-link
            to="/"
            class="inline-flex h-9 items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground no-underline transition-colors hover:bg-primary/90"
          >
            返回首页
          </router-link>
          <router-link
            to="/login"
            class="inline-flex h-9 items-center justify-center rounded-md border border-input bg-card px-4 text-sm font-medium text-foreground no-underline transition-colors hover:bg-accent hover:text-accent-foreground"
          >
            前往登录
          </router-link>
        </div>
      </div>
    </main>
  </div>
</template>
