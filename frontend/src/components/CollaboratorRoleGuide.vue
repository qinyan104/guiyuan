<script setup lang="ts">
defineProps<{ visible: boolean }>()
</script>

<template>
  <div v-if="visible" class="mb-3.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
    <div class="rounded-xl border border-border bg-muted/40 px-3.5 py-2.5 text-xs leading-relaxed text-muted-foreground">
      <div class="mb-1 flex items-center gap-1.5 text-xs font-semibold text-foreground">
        <span class="size-2 shrink-0 rounded-full bg-primary" />
        <strong>编辑者</strong>
      </div>
      <p class="m-0">编辑者可修改族谱内容，但不能删除所有者或执行高风险合并操作。</p>
    </div>
    <div class="rounded-xl border border-border bg-muted/40 px-3.5 py-2.5 text-xs leading-relaxed text-muted-foreground">
      <div class="mb-1 flex items-center gap-1.5 text-xs font-semibold text-foreground">
        <span class="size-2 shrink-0 rounded-full bg-emerald-500" />
        <strong>浏览者</strong>
      </div>
      <p class="m-0">浏览者只能查看族谱，系统会自动对在世成员的生日、照片等敏感信息进行脱敏。</p>
    </div>
  </div>
</template>
