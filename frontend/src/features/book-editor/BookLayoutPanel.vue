<script setup lang="ts">
import AppSelect, { type AppSelectOption } from '../../components/AppSelect.vue'
import type { BookExportConfig } from './bookConfig'
import type { GujiFontStyle, GujiLayoutMode } from './bookGujiHtmlExport'
import type { MarriedOutMode } from './bookModel'

const props = defineProps<{
  activeTab: 'modern' | 'guji' | 'draft'
  config: BookExportConfig
  markdownLength: number
  peopleCount: number
  familyCount: number
  omittedMarriedOutCount: number
  proofreadMode: boolean
  proofreadOnlyChanged: boolean
  diffLoading: boolean
  diffSummary: {
    totalChanged: number
    addedCount: number
    modifiedCount: number
    deletedCount: number
  } | null
}>()

const emit = defineEmits<{
  (e: 'update:config', value: BookExportConfig): void
  (e: 'update:proofreadMode', value: boolean): void
  (e: 'update:proofreadOnlyChanged', value: boolean): void
}>()

const gujiFontTiles: { value: GujiFontStyle; label: string; title: string; fontFamily: string }[] = [
  {
    value: 'fangsong',
    label: '清刻仿宋',
    title: '聚珍仿宋瘦劲风骨，最贴近清代线装谱本',
    fontFamily: "'FangSong', 'STFangsong', '仿宋', serif",
  },
  {
    value: 'songti',
    label: '雕版宋体',
    title: '明清刻本端庄中宋，横细竖粗辨识度高',
    fontFamily: "'Songti SC', 'Noto Serif SC', 'SimSun', '宋体', serif",
  },
  {
    value: 'kaiti',
    label: '写刻楷体',
    title: '温润书卷写刻气息，适合家藏手书风格',
    fontFamily: "'KaiTi', 'STKaiti', '楷体', serif",
  },
]

const marriedOutOptions: AppSelectOption[] = [
  {
    value: 'stop-at-daughter',
    label: '仅记出嫁与子女',
    hint: '女儿记适某与所生子女，外孙及以下不续立传',
  },
  {
    value: 'appendix',
    label: '单列《外嫁支录》',
    hint: '主世系只录本宗，外嫁后裔统一收入书末附卷',
  },
  {
    value: 'inline',
    label: '同世并录（标外嫁支）',
    hint: '外嫁后裔按世次并入正文，逐条标注外嫁支',
  },
]

const marriedOutDescriptions: Record<MarriedOutMode, string> = {
  'stop-at-daughter': '女儿记适某与子女，外孙及以下不续立传。',
  appendix: '主世系只录本宗，外嫁后裔归入《外嫁支录》。',
  inline: '外嫁后裔按世次并入正文，逐条标注外嫁支。',
}

function updateLayout<K extends keyof BookExportConfig['layout']>(key: K, value: BookExportConfig['layout'][K]) {
  emit('update:config', {
    ...props.config,
    layout: {
      ...props.config.layout,
      [key]: value,
    },
  })
}

function updateMarriedOutMode(value: string) {
  emit('update:config', {
    ...props.config,
    marriedOutMode: value as MarriedOutMode,
  })
}

function setGujiLayoutMode(value: GujiLayoutMode) {
  updateLayout('gujiLayoutMode', value)
}
</script>

<template>
  <div class="flex flex-col">
    <!-- 现代谱书参数 -->
    <template v-if="activeTab === 'modern'">
      <div class="divide-y divide-border px-4">
        <div class="grid gap-3 py-3.5">
          <p class="m-0 text-[11px] font-medium text-muted-foreground">纸墨与配色</p>

          <div class="flex flex-col gap-1.5">
            <span class="text-xs text-foreground">配色</span>
            <div class="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1" role="group" aria-label="现代谱书配色" data-testid="modern-accent">
              <button
                type="button"
                class="tone-focus inline-flex h-7 cursor-pointer items-center justify-center gap-1.5 rounded-md border-0 text-xs font-medium transition-all"
                :class="
                  config.layout.modernAccent === 'vermilion'
                    ? 'bg-card text-foreground shadow-2xs'
                    : 'bg-transparent text-muted-foreground hover:text-foreground'
                "
                :aria-pressed="config.layout.modernAccent === 'vermilion'"
                data-testid="modern-accent-vermilion"
                @click="updateLayout('modernAccent', 'vermilion')"
              >
                <span class="size-1.5 rounded-full bg-[var(--color-book-vermilion)]" aria-hidden="true" />
                <span>朱红</span>
              </button>
              <button
                type="button"
                class="tone-focus inline-flex h-7 cursor-pointer items-center justify-center gap-1.5 rounded-md border-0 text-xs font-medium transition-all"
                :class="
                  config.layout.modernAccent === 'ink'
                    ? 'bg-card text-foreground shadow-2xs'
                    : 'bg-transparent text-muted-foreground hover:text-foreground'
                "
                :aria-pressed="config.layout.modernAccent === 'ink'"
                data-testid="modern-accent-ink"
                @click="updateLayout('modernAccent', 'ink')"
              >
                <span class="size-1.5 rounded-full bg-foreground" aria-hidden="true" />
                <span>墨黑</span>
              </button>
              <button
                type="button"
                class="tone-focus inline-flex h-7 cursor-pointer items-center justify-center gap-1.5 rounded-md border-0 text-xs font-medium transition-all"
                :class="
                  config.layout.modernAccent === 'pine'
                    ? 'bg-card text-foreground shadow-2xs'
                    : 'bg-transparent text-muted-foreground hover:text-foreground'
                "
                :aria-pressed="config.layout.modernAccent === 'pine'"
                data-testid="modern-accent-pine"
                @click="updateLayout('modernAccent', 'pine')"
              >
                <span class="size-1.5 rounded-full bg-[#2f4f3e]" aria-hidden="true" />
                <span>松烟绿</span>
              </button>
              <button
                type="button"
                class="tone-focus inline-flex h-7 cursor-pointer items-center justify-center gap-1.5 rounded-md border-0 text-xs font-medium transition-all"
                :class="
                  config.layout.modernAccent === 'indigo'
                    ? 'bg-card text-foreground shadow-2xs'
                    : 'bg-transparent text-muted-foreground hover:text-foreground'
                "
                :aria-pressed="config.layout.modernAccent === 'indigo'"
                data-testid="modern-accent-indigo"
                @click="updateLayout('modernAccent', 'indigo')"
              >
                <span class="size-1.5 rounded-full bg-[#1e3a5f]" aria-hidden="true" />
                <span>靛蓝</span>
              </button>
            </div>
          </div>

          <div class="flex flex-col gap-1.5">
            <span class="text-xs text-foreground">纸色</span>
            <div class="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1" role="group" aria-label="现代谱书纸张底色">
              <button
                type="button"
                class="tone-focus inline-flex h-7 cursor-pointer items-center justify-center gap-1.5 rounded-md border-0 text-xs font-medium transition-all"
                :class="
                  config.layout.modernPaperTone === 'white'
                    ? 'bg-card text-foreground shadow-2xs'
                    : 'bg-transparent text-muted-foreground hover:text-foreground'
                "
                :aria-pressed="config.layout.modernPaperTone === 'white'"
                @click="updateLayout('modernPaperTone', 'white')"
              >
                <span class="size-2 rounded-full border border-border bg-white" aria-hidden="true" />
                <span>素白</span>
              </button>
              <button
                type="button"
                class="tone-focus inline-flex h-7 cursor-pointer items-center justify-center gap-1.5 rounded-md border-0 text-xs font-medium transition-all"
                :class="
                  config.layout.modernPaperTone === 'warm'
                    ? 'bg-card text-foreground shadow-2xs'
                    : 'bg-transparent text-muted-foreground hover:text-foreground'
                "
                :aria-pressed="config.layout.modernPaperTone === 'warm'"
                @click="updateLayout('modernPaperTone', 'warm')"
              >
                <span class="size-2 rounded-full border border-border bg-[#fbf8f2]" aria-hidden="true" />
                <span>微暖</span>
              </button>
            </div>
          </div>
        </div>

        <div class="grid gap-3 py-3.5">
          <p class="m-0 text-[11px] font-medium text-muted-foreground">版面与印章</p>

          <div class="flex flex-col gap-1.5">
            <span class="text-xs text-foreground">字号密度</span>
            <div class="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1" role="group" aria-label="现代谱书字号密度">
              <button
                type="button"
                class="tone-focus h-7 cursor-pointer rounded-md border-0 text-xs font-medium transition-all"
                :class="
                  config.layout.modernFontSize === 9.5
                    ? 'bg-card text-foreground shadow-2xs'
                    : 'bg-transparent text-muted-foreground hover:text-foreground'
                "
                :aria-pressed="config.layout.modernFontSize === 9.5"
                @click="updateLayout('modernFontSize', 9.5)"
              >
                紧凑
              </button>
              <button
                type="button"
                class="tone-focus h-7 cursor-pointer rounded-md border-0 text-xs font-medium transition-all"
                :class="
                  config.layout.modernFontSize === 11
                    ? 'bg-card text-foreground shadow-2xs'
                    : 'bg-transparent text-muted-foreground hover:text-foreground'
                "
                :aria-pressed="config.layout.modernFontSize === 11"
                @click="updateLayout('modernFontSize', 11)"
              >
                标准
              </button>
              <button
                type="button"
                class="tone-focus h-7 cursor-pointer rounded-md border-0 text-xs font-medium transition-all"
                :class="
                  config.layout.modernFontSize === 12.5
                    ? 'bg-card text-foreground shadow-2xs'
                    : 'bg-transparent text-muted-foreground hover:text-foreground'
                "
                :aria-pressed="config.layout.modernFontSize === 12.5"
                @click="updateLayout('modernFontSize', 12.5)"
              >
                舒朗
              </button>
            </div>
          </div>

          <div class="flex flex-col gap-1.5">
            <span class="text-xs text-foreground">开本</span>
            <div class="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1" role="group" aria-label="现代谱书纸张开本" data-testid="modern-paper">
              <button
                type="button"
                class="tone-focus h-7 cursor-pointer rounded-md border-0 text-xs font-medium transition-all"
                :class="
                  config.layout.modernPaper === 'a4'
                    ? 'bg-card text-foreground shadow-2xs'
                    : 'bg-transparent text-muted-foreground hover:text-foreground'
                "
                :aria-pressed="config.layout.modernPaper === 'a4'"
                data-testid="modern-paper-a4"
                @click="updateLayout('modernPaper', 'a4')"
              >
                A4 标准
              </button>
              <button
                type="button"
                class="tone-focus h-7 cursor-pointer rounded-md border-0 text-xs font-medium transition-all"
                :class="
                  config.layout.modernPaper === 'b5'
                    ? 'bg-card text-foreground shadow-2xs'
                    : 'bg-transparent text-muted-foreground hover:text-foreground'
                "
                :aria-pressed="config.layout.modernPaper === 'b5'"
                data-testid="modern-paper-b5"
                @click="updateLayout('modernPaper', 'b5')"
              >
                B5 精装
              </button>
            </div>
          </div>

          <div class="flex flex-col gap-1.5">
            <label for="input-modern-seal" class="text-xs text-foreground">封面印章</label>
            <input
              id="input-modern-seal"
              :value="config.layout.sealText"
              type="text"
              maxlength="6"
              placeholder="默认：堂号印 / 归源藏版"
              class="tone-focus h-8 w-full rounded-md border border-border bg-background px-2.5 text-xs text-foreground placeholder:text-muted-foreground/70"
              @input="updateLayout('sealText', ($event.target as HTMLInputElement).value)"
            />
          </div>
        </div>

        <div class="grid gap-3 py-3.5">
          <p class="m-0 text-[11px] font-medium text-muted-foreground">内容与体例</p>

          <div class="flex items-center justify-between gap-2">
            <label for="switch-modern-index" class="cursor-pointer text-xs text-foreground">
              附双栏人名索引
            </label>
            <button
              id="switch-modern-index"
              type="button"
              role="switch"
              class="tone-switch"
              data-tone="primary"
              :aria-checked="config.layout.includeIndex"
              data-testid="modern-index"
              @click="updateLayout('includeIndex', !config.layout.includeIndex)"
            >
              <span class="tone-switch-thumb" aria-hidden="true" />
            </button>
          </div>

          <div class="flex flex-col gap-1.5">
            <span class="text-xs text-foreground">外嫁支体例</span>
            <AppSelect
              :modelValue="config.marriedOutMode"
              variant="compact"
              :options="marriedOutOptions"
              data-testid="married-out-mode"
              @update:model-value="updateMarriedOutMode"
            />
            <div class="text-[11px] leading-relaxed text-muted-foreground" data-testid="married-out-mode-desc">
              {{ marriedOutDescriptions[config.marriedOutMode] }}
            </div>
            <div
              v-if="omittedMarriedOutCount > 0"
              class="text-[11px] leading-relaxed text-muted-foreground"
              data-testid="omitted-married-out-hint"
            >
              当前已略去外嫁支后裔 {{ omittedMarriedOutCount }} 人
            </div>
          </div>
        </div>
      </div>
    </template>

    <!-- 古籍竖排参数 -->
    <template v-else-if="activeTab === 'guji'">
      <div class="divide-y divide-border px-4">
        <div class="grid gap-3 py-3.5">
          <p class="m-0 text-[11px] font-medium text-muted-foreground">纸墨与栏线</p>

          <div class="flex flex-col gap-1.5">
            <span class="text-xs text-foreground">栏线</span>
            <div class="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1" role="group" aria-label="古籍栏线风格" data-testid="guji-style">
              <button
                type="button"
                class="tone-focus inline-flex h-7 cursor-pointer items-center justify-center gap-1 rounded-md border-0 text-xs font-medium transition-all"
                :class="
                  config.layout.gujiStyle === 'zhusilan'
                    ? 'bg-card text-foreground shadow-2xs'
                    : 'bg-transparent text-muted-foreground hover:text-foreground'
                "
                :aria-pressed="config.layout.gujiStyle === 'zhusilan'"
                data-testid="guji-style-zhusilan"
                @click="updateLayout('gujiStyle', 'zhusilan')"
              >
                <span class="size-1.5 rounded-full bg-[var(--color-book-vermilion)]" aria-hidden="true" />
                <span>朱丝</span>
              </button>
              <button
                type="button"
                class="tone-focus inline-flex h-7 cursor-pointer items-center justify-center gap-1 rounded-md border-0 text-xs font-medium transition-all"
                :class="
                  config.layout.gujiStyle === 'wusilan'
                    ? 'bg-card text-foreground shadow-2xs'
                    : 'bg-transparent text-muted-foreground hover:text-foreground'
                "
                :aria-pressed="config.layout.gujiStyle === 'wusilan'"
                data-testid="guji-style-wusilan"
                @click="updateLayout('gujiStyle', 'wusilan')"
              >
                <span class="size-1.5 rounded-full bg-foreground" aria-hidden="true" />
                <span>乌丝</span>
              </button>
              <button
                type="button"
                class="tone-focus inline-flex h-7 cursor-pointer items-center justify-center gap-1 rounded-md border-0 text-xs font-medium transition-all"
                :class="
                  config.layout.gujiStyle === 'lanyin'
                    ? 'bg-card text-foreground shadow-2xs'
                    : 'bg-transparent text-muted-foreground hover:text-foreground'
                "
                :aria-pressed="config.layout.gujiStyle === 'lanyin'"
                data-testid="guji-style-lanyin"
                @click="updateLayout('gujiStyle', 'lanyin')"
              >
                <span class="size-1.5 rounded-full bg-[#1e3a5f]" aria-hidden="true" />
                <span>蓝印</span>
              </button>
            </div>
          </div>

          <div class="flex flex-col gap-1.5">
            <span class="text-xs text-foreground">纸色</span>
            <div class="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1" role="group" aria-label="古籍纸张色泽" data-testid="guji-paper-tone">
              <button
                type="button"
                class="tone-focus inline-flex h-7 cursor-pointer items-center justify-center gap-1 rounded-md border-0 text-xs font-medium transition-all"
                :class="
                  config.layout.gujiPaperTone === 'white'
                    ? 'bg-card text-foreground shadow-2xs'
                    : 'bg-transparent text-muted-foreground hover:text-foreground'
                "
                :aria-pressed="config.layout.gujiPaperTone === 'white'"
                @click="updateLayout('gujiPaperTone', 'white')"
              >
                <span class="size-2 rounded-full border border-border bg-white" aria-hidden="true" />
                <span>素白</span>
              </button>
              <button
                type="button"
                class="tone-focus inline-flex h-7 cursor-pointer items-center justify-center gap-1 rounded-md border-0 text-xs font-medium transition-all"
                :class="
                  config.layout.gujiPaperTone === 'xuan'
                    ? 'bg-card text-foreground shadow-2xs'
                    : 'bg-transparent text-muted-foreground hover:text-foreground'
                "
                :aria-pressed="config.layout.gujiPaperTone === 'xuan'"
                @click="updateLayout('gujiPaperTone', 'xuan')"
              >
                <span class="size-2 rounded-full border border-border bg-[#f8f2e4]" aria-hidden="true" />
                <span>暖宣</span>
              </button>
              <button
                type="button"
                class="tone-focus inline-flex h-7 cursor-pointer items-center justify-center gap-1 rounded-md border-0 text-xs font-medium transition-all"
                :class="
                  config.layout.gujiPaperTone === 'bamboo'
                    ? 'bg-card text-foreground shadow-2xs'
                    : 'bg-transparent text-muted-foreground hover:text-foreground'
                "
                :aria-pressed="config.layout.gujiPaperTone === 'bamboo'"
                @click="updateLayout('gujiPaperTone', 'bamboo')"
              >
                <span class="size-2 rounded-full border border-border bg-[#f2e6c9]" aria-hidden="true" />
                <span>竹黄</span>
              </button>
            </div>
          </div>
        </div>

        <div class="grid gap-3 py-3.5">
          <p class="m-0 text-[11px] font-medium text-muted-foreground">刻本与印章</p>

          <div class="flex flex-col gap-1.5">
            <span class="text-xs text-foreground">装订</span>
            <div class="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1" role="group" aria-label="古籍装订方式" data-testid="guji-layout-mode">
              <button
                type="button"
                class="tone-focus h-7 cursor-pointer rounded-md border-0 text-xs font-medium transition-all"
                :class="
                  config.layout.gujiLayoutMode === 'spread'
                    ? 'bg-card text-foreground shadow-2xs'
                    : 'bg-transparent text-muted-foreground hover:text-foreground'
                "
                :aria-pressed="config.layout.gujiLayoutMode === 'spread'"
                title="一叶双页 + 中间折缝，打印后对折线装"
                data-testid="guji-layout-spread"
                @click="setGujiLayoutMode('spread')"
              >
                对折线装
              </button>
              <button
                type="button"
                class="tone-focus h-7 cursor-pointer rounded-md border-0 text-xs font-medium transition-all"
                :class="
                  config.layout.gujiLayoutMode === 'single'
                    ? 'bg-card text-foreground shadow-2xs'
                    : 'bg-transparent text-muted-foreground hover:text-foreground'
                "
                :aria-pressed="config.layout.gujiLayoutMode === 'single'"
                title="一页半叶竖版，适合手机阅读或竖版直打"
                data-testid="guji-layout-single"
                @click="setGujiLayoutMode('single')"
              >
                单页竖版
              </button>
            </div>
          </div>

          <div class="flex flex-col gap-1.5">
            <span class="text-xs text-foreground">字体</span>
            <div class="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1" role="group" aria-label="古籍刻本字体" data-testid="guji-font">
              <button
                v-for="item in gujiFontTiles"
                :key="item.value"
                type="button"
                class="tone-focus flex cursor-pointer flex-col items-center gap-0.5 rounded-md border-0 py-1.5 text-center transition-all"
                :class="
                  config.layout.gujiFont === item.value
                    ? 'bg-card text-foreground shadow-2xs'
                    : 'bg-transparent text-muted-foreground hover:text-foreground'
                "
                :aria-pressed="config.layout.gujiFont === item.value"
                :title="item.title"
                :data-testid="`guji-font-${item.value}`"
                @click="updateLayout('gujiFont', item.value)"
              >
                <span class="text-base leading-tight" :style="{ fontFamily: item.fontFamily }" aria-hidden="true">
                  永
                </span>
                <span class="text-xs font-medium">{{ item.label.slice(-2) }}</span>
              </button>
            </div>
          </div>

          <div class="flex flex-col gap-1.5">
            <span class="text-xs text-foreground">句读</span>
            <div class="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1" role="group" aria-label="古籍句读样式" data-testid="guji-punct">
              <button
                type="button"
                class="tone-focus inline-flex h-7 cursor-pointer items-center justify-center gap-1.5 rounded-md border-0 text-xs font-medium transition-all"
                :class="
                  config.layout.gujiPunct === 'zhudian'
                    ? 'bg-card text-foreground shadow-2xs'
                    : 'bg-transparent text-muted-foreground hover:text-foreground'
                "
                :aria-pressed="config.layout.gujiPunct === 'zhudian'"
                title="句读偏右以朱砂轻点，如善本批校"
                data-testid="guji-punct-zhudian"
                @click="updateLayout('gujiPunct', 'zhudian')"
              >
                <span class="size-1.5 rounded-full bg-[var(--color-book-vermilion)]" aria-hidden="true" />
                <span>朱笔</span>
              </button>
              <button
                type="button"
                class="tone-focus inline-flex h-7 cursor-pointer items-center justify-center gap-1.5 rounded-md border-0 text-xs font-medium transition-all"
                :class="
                  config.layout.gujiPunct === 'ink'
                    ? 'bg-card text-foreground shadow-2xs'
                    : 'bg-transparent text-muted-foreground hover:text-foreground'
                "
                :aria-pressed="config.layout.gujiPunct === 'ink'"
                title="全墨竖排现代标点，清晰素净"
                data-testid="guji-punct-ink"
                @click="updateLayout('gujiPunct', 'ink')"
              >
                <span class="size-1.5 rounded-full bg-foreground" aria-hidden="true" />
                <span>墨色</span>
              </button>
            </div>
          </div>

          <div class="flex flex-col gap-1.5">
            <span class="text-xs text-foreground">开本</span>
            <div class="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1" role="group" aria-label="古籍纸张开本" data-testid="guji-paper">
              <button
                type="button"
                class="tone-focus h-7 cursor-pointer rounded-md border-0 text-xs font-medium transition-all"
                :class="
                  config.layout.gujiPaper === 'a4'
                    ? 'bg-card text-foreground shadow-2xs'
                    : 'bg-transparent text-muted-foreground hover:text-foreground'
                "
                :aria-pressed="config.layout.gujiPaper === 'a4'"
                data-testid="guji-paper-a4"
                @click="updateLayout('gujiPaper', 'a4')"
              >
                A4 标准
              </button>
              <button
                type="button"
                class="tone-focus h-7 cursor-pointer rounded-md border-0 text-xs font-medium transition-all"
                :class="
                  config.layout.gujiPaper === 'b5'
                    ? 'bg-card text-foreground shadow-2xs'
                    : 'bg-transparent text-muted-foreground hover:text-foreground'
                "
                :aria-pressed="config.layout.gujiPaper === 'b5'"
                data-testid="guji-paper-b5"
                @click="updateLayout('gujiPaper', 'b5')"
              >
                B5 精装
              </button>
            </div>
          </div>

          <div class="flex flex-col gap-1.5">
            <label for="input-guji-seal" class="text-xs text-foreground">封面印章</label>
            <input
              id="input-guji-seal"
              :value="config.layout.sealText"
              type="text"
              maxlength="6"
              placeholder="默认：堂号印 / 归源藏版"
              class="tone-focus h-8 w-full rounded-md border border-border bg-background px-2.5 text-xs text-foreground placeholder:text-muted-foreground/70"
              data-testid="guji-seal-input"
              @input="updateLayout('sealText', ($event.target as HTMLInputElement).value)"
            />
          </div>
        </div>

        <div class="grid gap-2.5 py-3.5">
          <p class="m-0 text-[11px] font-medium text-muted-foreground">装帧开关</p>

          <div v-if="config.layout.gujiLayoutMode === 'spread'" class="flex items-center justify-between gap-2">
            <label for="switch-guji-fish-tail" class="cursor-pointer text-xs text-foreground">
              双花鱼尾
            </label>
            <button
              id="switch-guji-fish-tail"
              type="button"
              role="switch"
              class="tone-switch"
              data-tone="primary"
              :aria-checked="config.layout.showFishTail"
              data-testid="guji-fish-tail"
              @click="updateLayout('showFishTail', !config.layout.showFishTail)"
            >
              <span class="tone-switch-thumb" aria-hidden="true" />
            </button>
          </div>
          <div class="flex items-center justify-between gap-2">
            <label
              for="switch-guji-inline-jiazhu"
              class="cursor-pointer text-xs text-foreground"
              title="将配偶生卒等括号注记转为传统行内双行小字夹注"
            >
              双行夹注
            </label>
            <button
              id="switch-guji-inline-jiazhu"
              type="button"
              role="switch"
              class="tone-switch"
              data-tone="primary"
              :aria-checked="config.layout.inlineJiazhu"
              title="将配偶生卒等括号注记转为传统行内双行小字夹注"
              data-testid="guji-inline-jiazhu"
              @click="updateLayout('inlineJiazhu', !config.layout.inlineJiazhu)"
            >
              <span class="tone-switch-thumb" aria-hidden="true" />
            </button>
          </div>
          <div v-if="config.layout.gujiLayoutMode === 'spread'" class="flex items-center justify-between gap-2">
            <label
              for="switch-guji-fold-guide"
              class="cursor-pointer text-xs text-foreground"
              title="在版心正中显示极细虚线折痕，方便打印后对折线装"
            >
              对折中缝线
            </label>
            <button
              id="switch-guji-fold-guide"
              type="button"
              role="switch"
              class="tone-switch"
              data-tone="primary"
              :aria-checked="config.layout.gujiFoldGuide"
              data-testid="guji-fold-guide"
              @click="updateLayout('gujiFoldGuide', !config.layout.gujiFoldGuide)"
            >
              <span class="tone-switch-thumb" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div class="grid gap-1.5 py-3.5">
          <p class="m-0 text-[11px] font-medium text-muted-foreground">体例</p>
          <span class="text-xs text-foreground">外嫁支体例</span>
          <AppSelect
            :modelValue="config.marriedOutMode"
            variant="compact"
            :options="marriedOutOptions"
            data-testid="married-out-mode"
            @update:model-value="updateMarriedOutMode"
          />
          <div class="text-[11px] leading-relaxed text-muted-foreground" data-testid="married-out-mode-desc">
            {{ marriedOutDescriptions[config.marriedOutMode] }}
          </div>
          <div
            v-if="omittedMarriedOutCount > 0"
            class="text-[11px] leading-relaxed text-muted-foreground"
            data-testid="omitted-married-out-hint"
          >
            当前已略去外嫁支后裔 {{ omittedMarriedOutCount }} 人
          </div>
        </div>
      </div>
    </template>

    <!-- 文稿预览概览 -->
    <template v-else>
      <div class="border-b border-border bg-muted/20 px-4 py-3">
        <div class="grid grid-cols-3 gap-1.5">
          <div class="rounded-lg border border-border/70 bg-card/90 px-2.5 py-2 text-center">
            <div class="text-sm font-semibold tabular-nums text-foreground">{{ markdownLength }}</div>
            <div class="text-[10px] text-muted-foreground">正文字数</div>
          </div>
          <div class="rounded-lg border border-border/70 bg-card/90 px-2.5 py-2 text-center">
            <div class="text-sm font-semibold tabular-nums text-foreground">{{ peopleCount }}</div>
            <div class="text-[10px] text-muted-foreground">收录人物</div>
          </div>
          <div class="rounded-lg border border-border/70 bg-card/90 px-2.5 py-2 text-center">
            <div class="text-sm font-semibold tabular-nums text-foreground">{{ familyCount }}</div>
            <div class="text-[10px] text-muted-foreground">家庭单元</div>
          </div>
        </div>
        <p class="m-0 mt-2.5 text-[11px] leading-relaxed text-muted-foreground">
          右侧为可读文稿，导出 Markdown 后可在 Typora、Obsidian 中继续润色。
        </p>
      </div>

      <div class="divide-y divide-border px-4">
        <div class="grid gap-2.5 py-3.5">
          <p class="m-0 text-[11px] font-medium text-muted-foreground">校对模式</p>
          <div class="flex items-center justify-between gap-2">
            <label for="switch-proofread-mode" class="cursor-pointer text-xs text-foreground">
              红黑校对本
            </label>
            <button
              id="switch-proofread-mode"
              type="button"
              role="switch"
              class="tone-switch"
              data-tone="primary"
              :aria-checked="proofreadMode"
              data-testid="draft-proofread-mode"
              @click="emit('update:proofreadMode', !proofreadMode)"
            >
              <span class="tone-switch-thumb" aria-hidden="true" />
            </button>
          </div>
          <div v-if="proofreadMode" class="flex items-center justify-between gap-2">
            <label for="switch-proofread-only" class="cursor-pointer text-xs text-muted-foreground">
              仅显示有改动人物
            </label>
            <button
              id="switch-proofread-only"
              type="button"
              role="switch"
              class="tone-switch"
              data-tone="primary"
              :aria-checked="proofreadOnlyChanged"
              data-testid="draft-proofread-only"
              @click="emit('update:proofreadOnlyChanged', !proofreadOnlyChanged)"
            >
              <span class="tone-switch-thumb" aria-hidden="true" />
            </button>
          </div>
          <p v-if="proofreadMode" class="m-0 text-[11px] leading-relaxed text-muted-foreground">
            <template v-if="diffLoading">正在汇总修订记录...</template>
            <template v-else-if="diffSummary && diffSummary.totalChanged > 0">
              历史动态 {{ diffSummary.totalChanged }} 人（新增 {{ diffSummary.addedCount }} / 修改 {{ diffSummary.modifiedCount }} / 删除 {{ diffSummary.deletedCount }}）+ 精修标记
            </template>
            <template v-else>暂无字段级修订记录</template>
          </p>
        </div>

        <div class="grid gap-1.5 py-3.5">
          <p class="m-0 text-[11px] font-medium text-muted-foreground">体例</p>
          <span class="text-xs text-foreground">外嫁支体例</span>
          <AppSelect
            :modelValue="config.marriedOutMode"
            variant="compact"
            :options="marriedOutOptions"
            data-testid="married-out-mode"
            @update:model-value="updateMarriedOutMode"
          />
          <div class="text-[11px] leading-relaxed text-muted-foreground" data-testid="married-out-mode-desc">
            {{ marriedOutDescriptions[config.marriedOutMode] }}
          </div>
          <div
            v-if="omittedMarriedOutCount > 0"
            class="text-[11px] leading-relaxed text-muted-foreground"
            data-testid="omitted-married-out-hint"
          >
            当前已略去外嫁支后裔 {{ omittedMarriedOutCount }} 人
          </div>
        </div>
      </div>
    </template>
  </div>
</template>
