<script setup lang="ts">
import { ChevronDown, Copy, Eye } from 'lucide-vue-next'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { builtinSamples } from '../data/builtinDynastySamples'

type BuiltinSample = (typeof builtinSamples)[number]

defineProps<{
  samples: BuiltinSample[]
  expanded: boolean
  cloningSampleId: string | null
  title: string
  flat?: boolean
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
  <section :class="flat ? 'flex flex-col gap-3' : 'tone-tpl-section'">
    <p v-if="flat" class="m-0 text-xs text-[var(--tone-ink-muted)]">
      内置经典世系范本，支持直接在线浏览画布与出版效果，或一键拓印为自己的新族谱。
    </p>
    <button
      v-else
      data-slot="disclosure-trigger"
      type="button"
      class="tone-btn tone-tpl-toggle tone-focus flex cursor-pointer items-center gap-1.5"
      :aria-expanded="expanded"
      @click="$emit('update:expanded', !expanded)"
    >
      <ChevronDown :stroke-width="1.5" :class="cn('size-3.5 transition-transform', expanded && 'rotate-180')" />
      <span>{{ title }}</span>
    </button>

    <div v-show="flat || expanded" :class="flat ? 'grid grid-cols-1 gap-3 md:grid-cols-2' : 'mt-3 grid grid-cols-1 gap-3 md:grid-cols-2'">
      <article
        v-for="sample in samples"
        :key="sample.id"
        class="tone-tpl-card flex flex-col justify-between gap-3 sm:flex-row sm:items-center"
        tabindex="0"
        :aria-label="'模板：' + sample.publication.title"
      >
        <div class="min-w-0 flex-1">
          <h3 class="tone-tpl-title m-0 truncate">{{ sample.publication.title }}</h3>
          <div class="tone-tpl-meta mt-0.5 flex items-center gap-2 tabular-nums">
            <span>{{ sample.group }}</span>
            <span>·</span>
            <span>{{ getSamplePersonCount(sample) }} 位宗亲</span>
          </div>
        </div>

        <div class="flex shrink-0 items-center gap-1.5">
          <Button
            variant="ghost"
            size="sm"
            class="template-sub-btn preview-btn"
            title="浏览世系范本"
            @click.stop="$emit('preview', sample.id)"
          >
            <Eye :stroke-width="1.5" class="size-3.5" />
            预览
          </Button>
          <Button
            variant="outline"
            size="sm"
            class="template-sub-btn clone-btn"
            :disabled="cloningSampleId === sample.id"
            @click.stop="$emit('clone', sample)"
          >
            <Copy v-if="cloningSampleId !== sample.id" :stroke-width="1.5" class="size-3.5" />
            <span>{{ cloningSampleId === sample.id ? '拓印中...' : '以此建谱' }}</span>
          </Button>
        </div>
      </article>
    </div>
  </section>
</template>

<style scoped>
.tone-tpl-section {
  padding-top: 12px;
  border-top: 1px solid var(--tone-border-subtle);
}

.tone-tpl-toggle {
  border: 0;
  padding: 4px 2px;
  background: transparent;
  color: var(--tone-ink-faint);
  font-size: var(--tone-text-sm);
  font-weight: var(--tone-weight-medium);
  transition: color var(--duration-fast) ease;
}

.tone-tpl-toggle:hover {
  color: var(--tone-ink);
}

.tone-tpl-card {
  padding: 14px 16px;
  border-radius: var(--tone-radius-lg);
  corner-shape: var(--tone-corner-shape);
  background-color: var(--tone-bg-subtle);
  border: 1px solid var(--tone-border-subtle);
  transition: border-color var(--duration-fast) ease, background-color var(--duration-fast) ease;
}

.tone-tpl-card:hover {
  border-color: var(--tone-border);
  background-color: var(--tone-bg-surface);
}

.tone-tpl-title {
  font-family: var(--tone-font-sans);
  font-size: var(--tone-text-base);
  font-weight: var(--tone-weight-medium);
  color: var(--tone-ink);
}

.tone-tpl-meta {
  font-size: var(--tone-text-sm);
  color: var(--tone-ink-faint);
}
</style>
