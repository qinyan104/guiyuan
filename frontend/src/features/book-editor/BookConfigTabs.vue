<script setup lang="ts">
import { computed, ref } from 'vue'
import AppIcon from '../../components/AppIcon.vue'
import {
  applyBookStylePreset,
  BOOK_CLAUSE_LABELS,
  BOOK_SECTION_META,
  type BookClauseKey,
  type BookExportConfig,
  type BookSectionId,
  type BookStylePreset,
} from './bookConfig'

const props = defineProps<{
  config: BookExportConfig
  panelMode: 'rules' | 'sections'
}>()

const emit = defineEmits<{
  (e: 'update:config', value: BookExportConfig): void
}>()

const showAdvancedRules = ref(false)

const stylePresets: { value: BookStylePreset; label: string; title: string }[] = [
  { value: 'classic', label: '古籍严谨', title: '男加公、单字女补氏、汉字纪年' },
  { value: 'modern', label: '现代纪传', title: '保留原名、阿拉伯纪年、字号前置' },
  { value: 'concise', label: '档案简表', title: '精简字号与附记，适合速读' },
]

const privacyOptions: { value: BookExportConfig['textRules']['privacyMode']; label: string }[] = [
  { value: 'none', label: '不脱敏' },
  { value: 'hide-living-dates', label: '隐生年' },
  { value: 'mask-living-name', label: '隐名讳' },
]

function matchesPreset(rules: BookExportConfig['textRules'], preset: BookStylePreset): boolean {
  const target = applyBookStylePreset(rules, preset)
  return (
    rules.maleSuffix === target.maleSuffix &&
    rules.femaleSuffix === target.femaleSuffix &&
    rules.dateFormat === target.dateFormat &&
    rules.includeTitleName === target.includeTitleName &&
    rules.includeClan === target.includeClan &&
    rules.includeLifeClauses === target.includeLifeClauses &&
    rules.includeMarriages === target.includeMarriages &&
    rules.includeNotes === target.includeNotes &&
    rules.clauseOrder.length === target.clauseOrder.length &&
    rules.clauseOrder.every((key, idx) => key === target.clauseOrder[idx])
  )
}

const matchedPreset = computed<BookStylePreset | null>(() => {
  for (const preset of stylePresets) {
    if (matchesPreset(props.config.textRules, preset.value)) return preset.value
  }
  return null
})

const advancedSummary = computed(() => {
  const rules = props.config.textRules
  const dateLabel = rules.dateFormat === 'chinese' ? '汉字纪年' : '阿拉伯数字'
  const maleLabel = rules.maleSuffix === 'gong' ? '男加公' : '直书'
  const femaleLabel =
    rules.femaleSuffix === 'shi-single' ? '单姓补氏' : rules.femaleSuffix === 'shi-all' ? '皆补氏' : '女直书'
  return `${dateLabel} · ${maleLabel} · ${femaleLabel}`
})

const enabledSectionCount = computed(() => props.config.sections.filter(item => item.enabled).length)
const allSectionsEnabled = computed(() => enabledSectionCount.value === props.config.sections.length)

const liveSampleLine = computed(() => {
  const rules = props.config.textRules
  const fatherName = rules.maleSuffix === 'gong' ? '明远公' : '明远'
  const selfName =
    rules.privacyMode === 'mask-living-name' ? '张某' : rules.maleSuffix === 'gong' ? '建国公' : '建国'
  const spouseName =
    rules.femaleSuffix === 'shi-all' ? '王秀英氏' : rules.femaleSuffix === 'shi-single' ? '王氏' : '王秀英'
  const birthYear = rules.dateFormat === 'chinese' ? '一九五二' : '1952'

  const parts: string[] = []
  for (const key of rules.clauseOrder) {
    if (key === 'parent') {
      parts.push(`${fatherName}长子`)
    } else if (key === 'identity') {
      const idParts: string[] = []
      if (rules.includeTitleName) idParts.push('字承祖')
      if (rules.includeClan) idParts.push('系清河张氏')
      if (idParts.length > 0) parts.push(idParts.join('，'))
    } else if (key === 'life' && rules.includeLifeClauses) {
      if (rules.privacyMode === 'hide-living-dates') {
        parts.push('生年隐')
      } else {
        parts.push(`生于${birthYear}年`)
      }
    } else if (key === 'marriage' && rules.includeMarriages) {
      parts.push(`配${spouseName}`)
    }
  }
  const notePart = rules.includeNotes ? '，附记：迁居江南' : ''
  return `${selfName}，${parts.join('，')}${notePart}。`
})

function updateRules(patch: Partial<BookExportConfig['textRules']>) {
  emit('update:config', {
    ...props.config,
    textRules: {
      ...props.config.textRules,
      ...patch,
    },
  })
}

function selectPreset(preset: BookStylePreset) {
  emit('update:config', {
    ...props.config,
    textRules: applyBookStylePreset(props.config.textRules, preset),
  })
}

function moveClause(index: number, delta: -1 | 1) {
  const next = [...props.config.textRules.clauseOrder]
  const target = index + delta
  if (target < 0 || target >= next.length) return
  const [item] = next.splice(index, 1)
  next.splice(target, 0, item)
  updateRules({ clauseOrder: next })
}

function toggleSection(id: BookSectionId) {
  emit('update:config', {
    ...props.config,
    sections: props.config.sections.map(item => (item.id === id ? { ...item, enabled: !item.enabled } : item)),
  })
}

function enableAllSections() {
  emit('update:config', {
    ...props.config,
    sections: props.config.sections.map(item => ({ ...item, enabled: true })),
  })
}

function moveSection(index: number, delta: -1 | 1) {
  const next = [...props.config.sections]
  const target = index + delta
  if (target < 0 || target >= next.length) return
  const [item] = next.splice(index, 1)
  next.splice(target, 0, item)
  emit('update:config', { ...props.config, sections: next })
}

function clauseEnabled(key: BookClauseKey): boolean {
  if (key === 'parent') return true
  if (key === 'identity') return props.config.textRules.includeTitleName || props.config.textRules.includeClan
  if (key === 'life') return props.config.textRules.includeLifeClauses
  return props.config.textRules.includeMarriages
}
</script>

<template>
  <!-- 文风与行文规则 -->
  <div v-if="panelMode === 'rules'" class="flex flex-col" data-testid="book-rules-panel">
    <!-- 顶部预设 + 实时例句预览 -->
    <div class="space-y-3 border-b border-border bg-muted/20 px-4 py-3">
      <div class="space-y-1.5">
        <div class="flex items-center justify-between gap-2">
          <p class="m-0 text-[11px] font-medium text-muted-foreground">文风预设</p>
          <span
            v-if="matchedPreset === null"
            class="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground"
            data-testid="rule-custom-badge"
          >
            已自定义
          </span>
        </div>
        <div class="grid grid-cols-3 gap-1.5" role="group" aria-label="文风预设">
          <button
            v-for="preset in stylePresets"
            :key="preset.value"
            type="button"
            class="tone-focus h-7 cursor-pointer rounded-md border px-1.5 text-xs font-medium transition-colors"
            :class="
              matchedPreset === preset.value
                ? 'border-foreground bg-foreground text-background'
                : 'border-border bg-card text-foreground hover:bg-accent'
            "
            :title="preset.title"
            :aria-pressed="matchedPreset === preset.value"
            :data-testid="`rule-preset-${preset.value}`"
            @click="selectPreset(preset.value)"
          >
            {{ preset.label }}
          </button>
        </div>
      </div>

      <div class="rounded-lg border border-border/70 bg-card/90 px-3 py-2" data-testid="rule-live-preview">
        <p class="m-0 mb-1 text-[10px] font-medium tracking-wide text-muted-foreground">例句实时预览</p>
        <p class="m-0 text-xs leading-relaxed text-foreground">{{ liveSampleLine }}</p>
      </div>
    </div>

    <div class="divide-y divide-border px-4">
      <!-- 隐私保护（高频） -->
      <div class="grid gap-2 py-3.5">
        <p class="m-0 text-[11px] font-medium text-muted-foreground">隐私保护</p>
        <div class="flex flex-col gap-1.5">
          <span class="text-xs text-foreground">在世脱敏</span>
          <div class="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1" role="group" aria-label="在世成员脱敏">
            <button
              v-for="item in privacyOptions"
              :key="item.value"
              type="button"
              class="tone-focus h-7 cursor-pointer rounded-md border-0 text-xs font-medium transition-all"
              :class="
                config.textRules.privacyMode === item.value
                  ? 'bg-card text-foreground shadow-2xs'
                  : 'bg-transparent text-muted-foreground hover:text-foreground'
              "
              :aria-pressed="config.textRules.privacyMode === item.value"
              :data-testid="`rule-privacy-${item.value}`"
              @click="updateRules({ privacyMode: item.value })"
            >
              {{ item.label }}
            </button>
          </div>
        </div>
      </div>

      <!-- 高级微调（默认折叠） -->
      <div class="py-3">
        <button
          type="button"
          class="tone-focus flex w-full cursor-pointer items-center justify-between gap-2 rounded-md border-0 bg-transparent px-0 py-1 text-left transition-colors hover:text-foreground"
          :aria-expanded="showAdvancedRules"
          data-testid="rule-advanced-toggle"
          @click="showAdvancedRules = !showAdvancedRules"
        >
          <div class="min-w-0">
            <div class="text-xs font-medium text-foreground">高级微调</div>
            <div class="truncate text-[11px] text-muted-foreground">{{ advancedSummary }}</div>
          </div>
          <AppIcon
            :name="showAdvancedRules ? 'chevron-up' : 'chevron-down'"
            :size="14"
            :stroke-width="2"
            class="shrink-0 text-muted-foreground"
          />
        </button>

        <div v-if="showAdvancedRules" class="mt-3 grid gap-4 border-t border-border/60 pt-3.5" data-testid="rule-advanced-panel">
          <!-- 称谓与纪年 -->
          <div class="grid gap-3">
            <p class="m-0 text-[11px] font-medium text-muted-foreground">称谓与纪年</p>

            <div class="flex flex-col gap-1.5">
              <span class="text-xs text-foreground">纪年数字</span>
              <div class="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1" role="group" aria-label="纪年数字格式">
                <button
                  type="button"
                  class="tone-focus h-7 cursor-pointer rounded-md border-0 text-xs font-medium transition-all"
                  :class="
                    config.textRules.dateFormat === 'chinese'
                      ? 'bg-card text-foreground shadow-2xs'
                      : 'bg-transparent text-muted-foreground hover:text-foreground'
                  "
                  :aria-pressed="config.textRules.dateFormat === 'chinese'"
                  data-testid="rule-date-chinese"
                  @click="updateRules({ dateFormat: 'chinese' })"
                >
                  汉字纪年
                </button>
                <button
                  type="button"
                  class="tone-focus h-7 cursor-pointer rounded-md border-0 text-xs font-medium transition-all"
                  :class="
                    config.textRules.dateFormat === 'arabic'
                      ? 'bg-card text-foreground shadow-2xs'
                      : 'bg-transparent text-muted-foreground hover:text-foreground'
                  "
                  :aria-pressed="config.textRules.dateFormat === 'arabic'"
                  data-testid="rule-date-arabic"
                  @click="updateRules({ dateFormat: 'arabic' })"
                >
                  阿拉伯数字
                </button>
              </div>
            </div>

            <div class="flex flex-col gap-1.5">
              <span class="text-xs text-foreground">男性称谓</span>
              <div class="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1" role="group" aria-label="男性称谓后缀">
                <button
                  type="button"
                  class="tone-focus h-7 cursor-pointer rounded-md border-0 text-xs font-medium transition-all"
                  :class="
                    config.textRules.maleSuffix === 'gong'
                      ? 'bg-card text-foreground shadow-2xs'
                      : 'bg-transparent text-muted-foreground hover:text-foreground'
                  "
                  :aria-pressed="config.textRules.maleSuffix === 'gong'"
                  data-testid="rule-male-gong"
                  @click="updateRules({ maleSuffix: 'gong' })"
                >
                  加「公」
                </button>
                <button
                  type="button"
                  class="tone-focus h-7 cursor-pointer rounded-md border-0 text-xs font-medium transition-all"
                  :class="
                    config.textRules.maleSuffix === 'none'
                      ? 'bg-card text-foreground shadow-2xs'
                      : 'bg-transparent text-muted-foreground hover:text-foreground'
                  "
                  :aria-pressed="config.textRules.maleSuffix === 'none'"
                  data-testid="rule-male-none"
                  @click="updateRules({ maleSuffix: 'none' })"
                >
                  直书原名
                </button>
              </div>
            </div>

            <div class="flex flex-col gap-1.5">
              <span class="text-xs text-foreground">女性称谓</span>
              <div class="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1" role="group" aria-label="女性称谓后缀">
                <button
                  type="button"
                  class="tone-focus h-7 cursor-pointer rounded-md border-0 text-xs font-medium transition-all"
                  :class="
                    config.textRules.femaleSuffix === 'shi-single'
                      ? 'bg-card text-foreground shadow-2xs'
                      : 'bg-transparent text-muted-foreground hover:text-foreground'
                  "
                  :aria-pressed="config.textRules.femaleSuffix === 'shi-single'"
                  data-testid="rule-female-single"
                  @click="updateRules({ femaleSuffix: 'shi-single' })"
                >
                  单姓补氏
                </button>
                <button
                  type="button"
                  class="tone-focus h-7 cursor-pointer rounded-md border-0 text-xs font-medium transition-all"
                  :class="
                    config.textRules.femaleSuffix === 'shi-all'
                      ? 'bg-card text-foreground shadow-2xs'
                      : 'bg-transparent text-muted-foreground hover:text-foreground'
                  "
                  :aria-pressed="config.textRules.femaleSuffix === 'shi-all'"
                  data-testid="rule-female-all"
                  @click="updateRules({ femaleSuffix: 'shi-all' })"
                >
                  皆补氏
                </button>
                <button
                  type="button"
                  class="tone-focus h-7 cursor-pointer rounded-md border-0 text-xs font-medium transition-all"
                  :class="
                    config.textRules.femaleSuffix === 'none'
                      ? 'bg-card text-foreground shadow-2xs'
                      : 'bg-transparent text-muted-foreground hover:text-foreground'
                  "
                  :aria-pressed="config.textRules.femaleSuffix === 'none'"
                  data-testid="rule-female-none"
                  @click="updateRules({ femaleSuffix: 'none' })"
                >
                  直书原名
                </button>
              </div>
            </div>
          </div>

          <!-- 句式顺序 -->
          <div class="grid gap-2 border-t border-border/60 pt-3.5">
            <p class="m-0 text-[11px] font-medium text-muted-foreground">句式顺序</p>
            <ul class="m-0 flex list-none flex-col gap-1.5 p-0" data-testid="rule-clause-order">
              <li
                v-for="(key, idx) in config.textRules.clauseOrder"
                :key="key"
                class="flex items-center justify-between gap-2 rounded-md border border-border/70 px-2.5 py-1.5 text-xs transition-colors"
                :class="clauseEnabled(key) ? 'bg-card text-foreground' : 'bg-muted/30 text-muted-foreground'"
              >
                <div class="flex min-w-0 items-center gap-1.5">
                  <span class="inline-flex size-4 shrink-0 items-center justify-center rounded bg-muted text-[10px] font-medium tabular-nums text-muted-foreground">
                    {{ idx + 1 }}
                  </span>
                  <span class="truncate font-medium">{{ BOOK_CLAUSE_LABELS[key] }}</span>
                  <span
                    v-if="!clauseEnabled(key)"
                    class="shrink-0 rounded bg-muted px-1 py-0.5 text-[10px] font-medium text-muted-foreground"
                  >
                    已隐
                  </span>
                </div>
                <div class="flex shrink-0 items-center gap-0.5">
                  <button
                    type="button"
                    class="tone-focus inline-flex size-5 cursor-pointer items-center justify-center rounded border-0 bg-transparent text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30"
                    :aria-label="`上移${BOOK_CLAUSE_LABELS[key]}`"
                    :disabled="idx === 0"
                    @click="moveClause(idx, -1)"
                  >
                    <AppIcon name="chevron-up" :size="12" :stroke-width="2" />
                  </button>
                  <button
                    type="button"
                    class="tone-focus inline-flex size-5 cursor-pointer items-center justify-center rounded border-0 bg-transparent text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30"
                    :aria-label="`下移${BOOK_CLAUSE_LABELS[key]}`"
                    :disabled="idx === config.textRules.clauseOrder.length - 1"
                    @click="moveClause(idx, 1)"
                  >
                    <AppIcon name="chevron-down" :size="12" :stroke-width="2" />
                  </button>
                </div>
              </li>
            </ul>
          </div>

          <!-- 内容显隐 -->
          <div class="grid gap-2.5 border-t border-border/60 pt-3.5">
            <p class="m-0 text-[11px] font-medium text-muted-foreground">内容显隐</p>
            <div class="flex items-center justify-between gap-2">
              <label for="switch-rule-title" class="cursor-pointer text-xs text-foreground">显示字号</label>
              <button
                id="switch-rule-title"
                type="button"
                role="switch"
                class="tone-switch"
                data-tone="primary"
                :aria-checked="config.textRules.includeTitleName"
                @click="updateRules({ includeTitleName: !config.textRules.includeTitleName })"
              >
                <span class="tone-switch-thumb" aria-hidden="true" />
              </button>
            </div>
            <div class="flex items-center justify-between gap-2">
              <label for="switch-rule-clan" class="cursor-pointer text-xs text-foreground">显示支派</label>
              <button
                id="switch-rule-clan"
                type="button"
                role="switch"
                class="tone-switch"
                data-tone="primary"
                :aria-checked="config.textRules.includeClan"
                @click="updateRules({ includeClan: !config.textRules.includeClan })"
              >
                <span class="tone-switch-thumb" aria-hidden="true" />
              </button>
            </div>
            <div class="flex items-center justify-between gap-2">
              <label for="switch-rule-life" class="cursor-pointer text-xs text-foreground">显示生卒履历</label>
              <button
                id="switch-rule-life"
                type="button"
                role="switch"
                class="tone-switch"
                data-tone="primary"
                :aria-checked="config.textRules.includeLifeClauses"
                @click="updateRules({ includeLifeClauses: !config.textRules.includeLifeClauses })"
              >
                <span class="tone-switch-thumb" aria-hidden="true" />
              </button>
            </div>
            <div class="flex items-center justify-between gap-2">
              <label for="switch-rule-notes" class="cursor-pointer text-xs text-foreground">显示附记另系</label>
              <button
                id="switch-rule-notes"
                type="button"
                role="switch"
                class="tone-switch"
                data-tone="primary"
                :aria-checked="config.textRules.includeNotes"
                @click="updateRules({ includeNotes: !config.textRules.includeNotes })"
              >
                <span class="tone-switch-thumb" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>

  <!-- 书本章节编排 -->
  <div v-else class="flex flex-col" data-testid="book-sections-panel">
    <div class="flex items-center justify-between gap-2 border-b border-border bg-muted/20 px-4 py-2.5">
      <span class="text-xs font-medium tabular-nums text-foreground">
        已启用 {{ enabledSectionCount }} / {{ config.sections.length }} 章
      </span>
      <button
        v-if="!allSectionsEnabled"
        type="button"
        class="tone-focus cursor-pointer rounded-md border border-border bg-card px-2 py-0.5 text-[11px] font-medium text-foreground transition-colors hover:bg-accent"
        data-testid="sections-enable-all"
        @click="enableAllSections"
      >
        全部显示
      </button>
      <span v-else class="text-[11px] text-muted-foreground">已全选</span>
    </div>

    <div class="px-4 py-3.5">
      <ul class="m-0 flex list-none flex-col gap-1.5 p-0" data-testid="book-sections-list">
        <li
          v-for="(item, idx) in config.sections"
          :key="item.id"
          class="flex items-center justify-between gap-2 rounded-md border border-border/70 px-2.5 py-1.5 transition-colors"
          :class="item.enabled ? 'bg-card' : 'bg-muted/30'"
          :title="BOOK_SECTION_META[item.id].desc"
          :data-testid="`section-item-${item.id}`"
        >
          <label class="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              class="size-3.5 shrink-0 cursor-pointer accent-primary"
              :checked="item.enabled"
              :data-testid="`section-toggle-${item.id}`"
              @change="toggleSection(item.id)"
            />
            <span
              class="truncate text-xs font-medium"
              :class="item.enabled ? 'text-foreground' : 'text-muted-foreground line-through'"
            >
              {{ BOOK_SECTION_META[item.id].label }}
            </span>
          </label>
          <div class="flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              class="tone-focus inline-flex size-5 cursor-pointer items-center justify-center rounded border-0 bg-transparent text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30"
              :aria-label="`上移${BOOK_SECTION_META[item.id].label}`"
              :data-testid="`section-up-${item.id}`"
              :disabled="idx === 0"
              @click="moveSection(idx, -1)"
            >
              <AppIcon name="chevron-up" :size="12" :stroke-width="2" />
            </button>
            <button
              type="button"
              class="tone-focus inline-flex size-5 cursor-pointer items-center justify-center rounded border-0 bg-transparent text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30"
              :aria-label="`下移${BOOK_SECTION_META[item.id].label}`"
              :data-testid="`section-down-${item.id}`"
              :disabled="idx === config.sections.length - 1"
              @click="moveSection(idx, 1)"
            >
              <AppIcon name="chevron-down" :size="12" :stroke-width="2" />
            </button>
          </div>
        </li>
      </ul>

      <p class="m-0 mt-3 text-[11px] leading-relaxed text-muted-foreground">
        悬停可查看章节说明；调整顺序实时生效并自动保存至云端。
      </p>
    </div>
  </div>
</template>
