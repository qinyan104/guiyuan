<script setup lang="ts">
import { ChevronDown, Copy, Eye } from 'lucide-vue-next'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import { builtinSamples } from '../data/builtinDynastySamples'

type BuiltinSample = (typeof builtinSamples)[number]

defineProps<{
  samples: BuiltinSample[]
  expanded: boolean
  cloningSampleId: string | null
  title: string
}>()

defineEmits<{
  (event: 'update:expanded', value: boolean): void
  (event: 'preview', sampleId: string): void
  (event: 'clone', sample: BuiltinSample): void
}>()

function getSamplePersonCount(sample: BuiltinSample): number {
  return Object.keys(sample.publication?.people || {}).length
}
</script>

<template>
  <section>
    <div class="mb-3 flex items-center justify-between gap-3">
      <div class="flex items-center gap-2">
        <h2 class="m-0 font-sans text-sm font-semibold text-foreground">{{ title }}</h2>
        <Badge variant="secondary" size="sm">{{ samples.length }} 部范本</Badge>
      </div>
      <Button variant="ghost" size="sm" @click="$emit('update:expanded', !expanded)">
        <span>{{ expanded ? '收起' : '展开' }}</span>
        <ChevronDown :class="cn('size-3.5 transition-transform duration-150', !expanded && 'rotate-180')" />
      </Button>
    </div>

    <!-- 2 列对称网格，避免 2 张卡占 3 列右侧留大空洞 -->
    <div v-show="expanded" class="grid grid-cols-1 gap-3.5 md:grid-cols-2">
      <Card
        v-for="sample in samples"
        :key="sample.id"
        class="gap-0 py-3.5 transition-colors hover:border-foreground/25"
        tabindex="0"
        role="article"
        :aria-label="'模板：' + sample.publication.title"
      >
        <CardContent class="flex flex-col justify-between gap-3 px-4 sm:flex-row sm:items-center">
          <div class="min-w-0 flex-1">
            <div class="mb-1 flex flex-wrap items-center gap-1.5">
              <Badge variant="secondary" size="sm">{{ sample.group }}</Badge>
              <span class="text-xs tabular-nums text-muted-foreground">{{ getSamplePersonCount(sample) }} 位宗亲</span>
            </div>
            <h3 class="m-0 truncate font-serif text-[15px] font-semibold text-foreground">
              {{ sample.publication.title }}
            </h3>
            <p class="mt-0.5 mb-0 line-clamp-1 text-xs text-muted-foreground">{{ sample.publication.subtitle }}</p>
          </div>

          <div class="flex shrink-0 items-center gap-1.5">
            <Button
              variant="ghost"
              size="sm"
              class="template-sub-btn preview-btn"
              title="浏览世系范本"
              @click.stop="$emit('preview', sample.id)"
            >
              <Eye class="size-3.5" />
              预览
            </Button>
            <Button
              variant="outline"
              size="sm"
              class="template-sub-btn clone-btn"
              :disabled="cloningSampleId === sample.id"
              @click.stop="$emit('clone', sample)"
            >
              <Copy v-if="cloningSampleId !== sample.id" class="size-3.5" />
              <span>{{ cloningSampleId === sample.id ? '拓印中...' : '以此建谱' }}</span>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  </section>
</template>
