<script setup lang="ts">
import { computed, ref } from 'vue'
import type { BookGenerationSection, PublicationBookModel } from './bookModel'

const props = defineProps<{
  model: PublicationBookModel
}>()

const showAllLineageRows = ref(false)
const LINEAGE_PREVIEW_LIMIT = 80

const visibleLineageRows = computed(() =>
  showAllLineageRows.value ? props.model.lineageRows : props.model.lineageRows.slice(0, LINEAGE_PREVIEW_LIMIT),
)

function hasPreface(model: PublicationBookModel): boolean {
  const p = model.preface
  if (!p) return false
  return Boolean(p.ancestralOrigin || p.hallName || p.familyMotto || p.description || p.revisionNotes)
}

function sectionSubtitle(section: BookGenerationSection): string {
  return `${section.entries.length} 人`
}
</script>

<template>
  <article class="mx-auto max-w-[780px] text-foreground" data-testid="book-draft-preview">
    <!-- 书名与序言头 -->
    <header class="mb-8 border-b border-border pb-6">
      <h1 class="m-0 text-2xl font-semibold tracking-tight text-foreground">{{ model.title }}</h1>
      <p v-if="model.subtitle" class="m-0 mt-1.5 text-sm text-muted-foreground">{{ model.subtitle }}</p>
      <div class="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground tabular-nums">
        <span>收录 {{ model.totalPeopleCount }} 人</span>
        <span v-if="model.generations.length > 0">本宗 {{ model.generations.length }} 世</span>
        <span v-if="model.marriedOutGenerations.length > 0">外嫁支 {{ model.marriedOutGenerations.length }} 世</span>
      </div>
    </header>

    <!-- 谱序与堂号家训 -->
    <section v-if="hasPreface(model)" class="mb-8 flex flex-col gap-3">
      <h2 class="m-0 text-base font-semibold text-foreground">谱序与堂号</h2>
      <div
        v-if="model.preface?.ancestralOrigin || model.preface?.hallName || model.preface?.familyMotto"
        class="flex flex-wrap items-center gap-x-5 gap-y-1.5 rounded-lg border border-border bg-muted/30 px-4 py-3 text-xs"
      >
        <span v-if="model.preface?.ancestralOrigin">
          <strong class="font-medium text-muted-foreground">祖籍：</strong>
          <span class="text-foreground">{{ model.preface.ancestralOrigin }}</span>
        </span>
        <span v-if="model.preface?.hallName">
          <strong class="font-medium text-muted-foreground">堂号：</strong>
          <span class="text-foreground">{{ model.preface.hallName }}</span>
        </span>
        <span v-if="model.preface?.familyMotto">
          <strong class="font-medium text-muted-foreground">家训：</strong>
          <span class="text-foreground">{{ model.preface.familyMotto }}</span>
        </span>
      </div>
      <p v-if="model.preface?.description" class="m-0 text-sm leading-relaxed text-foreground/90">
        {{ model.preface.description }}
      </p>
      <p v-if="model.preface?.revisionNotes" class="m-0 text-xs leading-relaxed text-muted-foreground">
        修谱记事：{{ model.preface.revisionNotes }}
      </p>
    </section>

    <!-- 凡例说明 -->
    <section v-if="model.editorialNotes.length > 0" class="mb-8">
      <h2 class="m-0 mb-2.5 text-base font-semibold text-foreground">凡例</h2>
      <ul class="m-0 flex list-disc flex-col gap-1 pl-5 text-xs leading-relaxed text-muted-foreground">
        <li v-for="(note, idx) in model.editorialNotes" :key="idx">{{ note }}</li>
      </ul>
    </section>

    <!-- 正文：各世行传 -->
    <section v-if="model.generations.length > 0" class="mb-10 flex flex-col gap-7">
      <div v-for="section in model.generations" :key="`gen-${section.generation}`" class="flex flex-col gap-3">
        <div class="flex items-baseline justify-between border-b border-border/70 pb-2">
          <h2 class="m-0 text-base font-semibold text-foreground">{{ section.chineseLabel }}</h2>
          <span class="text-xs text-muted-foreground tabular-nums">{{ sectionSubtitle(section) }}</span>
        </div>

        <div class="flex flex-col gap-3.5">
          <div
            v-for="entry in section.entries"
            :key="entry.personId"
            class="flex flex-col gap-1 text-sm leading-relaxed"
          >
            <div class="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <strong class="font-semibold text-foreground">{{ entry.recordName }}</strong>
              <span v-if="entry.parentClause" class="text-xs text-muted-foreground">{{ entry.parentClause }}</span>
              <span v-if="entry.titleName" class="text-xs text-muted-foreground">{{ entry.titleName }}</span>
              <span v-if="entry.clan" class="text-xs text-muted-foreground">· {{ entry.clan }}</span>
            </div>

            <p v-if="entry.lifeClauses.length > 0" class="m-0 text-xs leading-relaxed text-muted-foreground">
              {{ entry.lifeClauses.join('；') }}。
            </p>

            <div v-if="entry.marriages.length > 0" class="flex flex-col gap-0.5 text-xs leading-relaxed text-foreground/85">
              <p v-for="m in entry.marriages" :key="m.familyId" class="m-0">
                <span class="text-muted-foreground">{{ m.relationLabel }}</span>
                <template v-if="m.spouseName"> {{ m.spouseName }}</template>
                <template v-if="m.spouseSummary">（{{ m.spouseSummary }}）</template>
                <template v-if="m.childrenClause">；{{ m.childrenClause }}</template>
                。
              </p>
            </div>

            <p v-if="entry.extraParentClauses.length > 0" class="m-0 text-xs text-muted-foreground">
              {{ entry.extraParentClauses.join('；') }}。
            </p>
            <p v-if="entry.mountClause" class="m-0 text-xs text-muted-foreground">{{ entry.mountClause }}。</p>
            <p v-if="entry.note" class="m-0 text-xs leading-relaxed text-muted-foreground">附记：{{ entry.note }}</p>
          </div>
        </div>
      </div>
    </section>

    <!-- 外嫁支录（仅 appendix 模式下存在） -->
    <section v-if="model.marriedOutGenerations.length > 0" class="mb-10 flex flex-col gap-6">
      <div class="border-b border-border pb-2">
        <h2 class="m-0 text-base font-semibold text-foreground">附卷 · 外嫁支录</h2>
      </div>
      <div v-for="section in model.marriedOutGenerations" :key="`mo-${section.generation}`" class="flex flex-col gap-3">
        <div class="flex items-baseline justify-between">
          <h3 class="m-0 text-sm font-semibold text-foreground">{{ section.chineseLabel }}</h3>
          <span class="text-xs text-muted-foreground tabular-nums">{{ sectionSubtitle(section) }}</span>
        </div>
        <div class="flex flex-col gap-2.5">
          <div v-for="entry in section.entries" :key="entry.personId" class="flex flex-col gap-0.5 text-xs leading-relaxed">
            <div>
              <strong class="text-sm font-semibold text-foreground">{{ entry.recordName }}</strong>
              <span v-if="entry.parentClause" class="ml-2 text-muted-foreground">{{ entry.parentClause }}</span>
            </div>
            <p v-if="entry.childrenClause" class="m-0 text-foreground/85">{{ entry.childrenClause }}。</p>
          </div>
        </div>
      </div>
    </section>

    <!-- 世系简表 -->
    <section v-if="model.lineageRows.length > 0" class="mb-4">
      <div class="mb-3 flex items-baseline justify-between">
        <h2 class="m-0 text-base font-semibold text-foreground">世系简表</h2>
        <span class="text-xs text-muted-foreground tabular-nums">共 {{ model.lineageRows.length }} 条</span>
      </div>
      <div class="overflow-x-auto rounded-lg border border-border">
        <table class="w-full border-collapse text-left text-xs">
          <thead>
            <tr class="border-b border-border bg-muted/40 text-muted-foreground">
              <th class="px-3 py-2 font-medium">世次</th>
              <th class="px-3 py-2 font-medium">姓名</th>
              <th class="px-3 py-2 font-medium">承系</th>
              <th class="px-3 py-2 font-medium">配偶</th>
              <th class="px-3 py-2 font-medium">子女</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-border/70">
            <tr v-for="row in visibleLineageRows" :key="row.personId">
              <td class="whitespace-nowrap px-3 py-2 text-muted-foreground tabular-nums">{{ row.generationLabel }}</td>
              <td class="whitespace-nowrap px-3 py-2 font-medium text-foreground">
                {{ row.name }}
                <span v-if="row.branchTag" class="ml-1 text-muted-foreground">({{ row.branchTag }})</span>
              </td>
              <td class="px-3 py-2 text-muted-foreground">{{ row.parentClause || '—' }}</td>
              <td class="px-3 py-2 text-muted-foreground">{{ row.spouses.length > 0 ? row.spouses.join('、') : '—' }}</td>
              <td class="px-3 py-2 text-muted-foreground">{{ row.childrenClause || '—' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div v-if="model.lineageRows.length > LINEAGE_PREVIEW_LIMIT" class="mt-3 text-center">
        <button
          type="button"
          class="tone-focus cursor-pointer rounded-md border border-border bg-card px-3 py-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
          @click="showAllLineageRows = !showAllLineageRows"
        >
          {{ showAllLineageRows ? '收起简表' : `展开全部 ${model.lineageRows.length} 条记录` }}
        </button>
      </div>
    </section>
  </article>
</template>
