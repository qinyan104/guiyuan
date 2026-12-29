<script setup lang="ts">
import { Button } from '@/components/ui/button'
import type { BookPersonEntry } from './bookModel'

export type FrontMatterEditTarget = 'cover' | 'preface' | 'editorial'

export interface FrontMatterDraft {
  title: string
  subtitle: string
  ancestralOrigin: string
  hallName: string
  familyMotto: string
  description: string
  revisionNotes: string
  editorialNotesText: string
}

const props = defineProps<{
  editingPersonEntry: BookPersonEntry | null
  editingAutoBiography: string
  editingDraftText: string
  editingFrontMatter: FrontMatterEditTarget | null
  fmDraft: FrontMatterDraft
}>()

const emit = defineEmits<{
  (e: 'update:editingDraftText', value: string): void
  (e: 'update:fmDraft', value: FrontMatterDraft): void
  (e: 'close-person'): void
  (e: 'save-person'): void
  (e: 'reset-person'): void
  (e: 'close-front-matter'): void
  (e: 'save-front-matter'): void
  (e: 'reset-front-matter'): void
}>()

function updateFmField<K extends keyof FrontMatterDraft>(key: K, value: FrontMatterDraft[K]) {
  emit('update:fmDraft', { ...props.fmDraft, [key]: value })
}
</script>

<template>
  <!-- 单人传文精修弹窗（不污染画布原数据，自动存云端配置） -->
  <div
    v-if="editingPersonEntry"
    class="fixed inset-0 z-50 flex items-center justify-center bg-background/70 p-4 backdrop-blur-xs"
    role="dialog"
    aria-modal="true"
    aria-label="精修人物传文"
    data-testid="override-dialog"
    @keydown.esc="emit('close-person')"
  >
    <div class="flex w-full max-w-lg flex-col gap-4 rounded-tone-lg border border-border bg-card p-5 shadow-tone-md">
      <div class="flex items-start justify-between gap-3">
        <div>
          <h2 class="m-0 text-sm font-semibold text-foreground">
            精修传文 · {{ editingPersonEntry.name }}
          </h2>
          <p class="m-0 mt-0.5 text-xs text-muted-foreground">
            {{ editingPersonEntry.generationLabel }} · 仅覆盖出版传文，不会修改画布原始资料
          </p>
        </div>
        <button
          type="button"
          class="tone-focus cursor-pointer rounded-tone-sm border-0 bg-transparent px-1.5 py-0.5 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
          @click="emit('close-person')"
        >
          关闭
        </button>
      </div>

      <div class="flex flex-col gap-1.5">
        <span class="text-xs text-muted-foreground">自动生成基准</span>
        <p class="m-0 rounded-tone-sm border border-border/70 bg-muted/30 px-3 py-2 text-xs leading-relaxed text-muted-foreground">
          {{ editingAutoBiography }}
        </p>
      </div>

      <div class="flex flex-col gap-1.5">
        <label for="override-textarea" class="text-xs font-medium text-foreground">精修正文</label>
        <textarea
          id="override-textarea"
          :value="editingDraftText"
          rows="5"
          class="tone-focus w-full resize-y rounded-tone-sm border border-border bg-background px-3 py-2 text-sm leading-relaxed text-foreground"
          data-testid="override-textarea"
          placeholder="输入润色后的完整人物传文..."
          @input="emit('update:editingDraftText', ($event.target as HTMLTextAreaElement).value)"
        />
      </div>

      <div class="flex items-center justify-between gap-2 pt-1">
        <Button
          v-if="editingPersonEntry.isOverridden"
          variant="ghost"
          size="sm"
          class="tone-focus h-8 rounded-tone-sm px-2.5 text-xs text-destructive hover:bg-destructive/10"
          type="button"
          data-testid="override-reset"
          @click="emit('reset-person')"
        >
          恢复自动生成
        </Button>
        <span v-else />
        <div class="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            class="tone-focus h-8 rounded-tone-sm px-3 text-xs"
            type="button"
            @click="emit('close-person')"
          >
            取消
          </Button>
          <Button
            variant="default"
            size="sm"
            class="tone-focus h-8 rounded-tone-sm px-3 text-xs"
            type="button"
            data-testid="override-save"
            @click="emit('save-person')"
          >
            保存精修
          </Button>
        </div>
      </div>
    </div>
  </div>

  <!-- 卷首精修弹窗（书名/副标题、谱序与堂号、凡例） -->
  <div
    v-if="editingFrontMatter"
    class="fixed inset-0 z-50 flex items-center justify-center bg-background/70 p-4 backdrop-blur-xs"
    role="dialog"
    aria-modal="true"
    aria-label="精修卷首内容"
    data-testid="front-matter-dialog"
    @keydown.esc="emit('close-front-matter')"
  >
    <div class="flex w-full max-w-lg flex-col gap-4 rounded-tone-lg border border-border bg-card p-5 shadow-tone-md">
      <div class="flex items-start justify-between gap-3">
        <div>
          <h2 class="m-0 text-sm font-semibold text-foreground">
            {{
              editingFrontMatter === 'cover'
                ? '精修书名与副标题'
                : editingFrontMatter === 'preface'
                  ? '精修谱序与堂号'
                  : '精修凡例'
            }}
          </h2>
          <p class="m-0 mt-0.5 text-xs text-muted-foreground">
            仅覆盖出版内容并存入云端，不会修改原族谱基础数据
          </p>
        </div>
        <button
          type="button"
          class="tone-focus cursor-pointer rounded-tone-sm border-0 bg-transparent px-1.5 py-0.5 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
          @click="emit('close-front-matter')"
        >
          关闭
        </button>
      </div>

      <template v-if="editingFrontMatter === 'cover'">
        <div class="flex flex-col gap-1.5">
          <label for="fm-title" class="text-xs font-medium text-foreground">书名</label>
          <input
            id="fm-title"
            :value="fmDraft.title"
            type="text"
            class="tone-focus w-full rounded-tone-sm border border-border bg-background px-3 py-2 text-sm text-foreground"
            @input="updateFmField('title', ($event.target as HTMLInputElement).value)"
          />
        </div>
        <div class="flex flex-col gap-1.5">
          <label for="fm-subtitle" class="text-xs font-medium text-foreground">副标题</label>
          <input
            id="fm-subtitle"
            :value="fmDraft.subtitle"
            type="text"
            class="tone-focus w-full rounded-tone-sm border border-border bg-background px-3 py-2 text-sm text-foreground"
            @input="updateFmField('subtitle', ($event.target as HTMLInputElement).value)"
          />
        </div>
      </template>

      <template v-else-if="editingFrontMatter === 'preface'">
        <div class="grid grid-cols-2 gap-3">
          <div class="flex flex-col gap-1.5">
            <label for="fm-origin" class="text-xs font-medium text-foreground">祖籍</label>
            <input
              id="fm-origin"
              :value="fmDraft.ancestralOrigin"
              type="text"
              class="tone-focus w-full rounded-tone-sm border border-border bg-background px-3 py-1.5 text-xs text-foreground"
              @input="updateFmField('ancestralOrigin', ($event.target as HTMLInputElement).value)"
            />
          </div>
          <div class="flex flex-col gap-1.5">
            <label for="fm-hall" class="text-xs font-medium text-foreground">堂号</label>
            <input
              id="fm-hall"
              :value="fmDraft.hallName"
              type="text"
              class="tone-focus w-full rounded-tone-sm border border-border bg-background px-3 py-1.5 text-xs text-foreground"
              @input="updateFmField('hallName', ($event.target as HTMLInputElement).value)"
            />
          </div>
        </div>
        <div class="flex flex-col gap-1.5">
          <label for="fm-motto" class="text-xs font-medium text-foreground">家训</label>
          <input
            id="fm-motto"
            :value="fmDraft.familyMotto"
            type="text"
            class="tone-focus w-full rounded-tone-sm border border-border bg-background px-3 py-1.5 text-xs text-foreground"
            @input="updateFmField('familyMotto', ($event.target as HTMLInputElement).value)"
          />
        </div>
        <div class="flex flex-col gap-1.5">
          <label for="fm-desc" class="text-xs font-medium text-foreground">谱序正文</label>
          <textarea
            id="fm-desc"
            :value="fmDraft.description"
            rows="4"
            class="tone-focus w-full resize-y rounded-tone-sm border border-border bg-background px-3 py-2 text-xs leading-relaxed text-foreground"
            @input="updateFmField('description', ($event.target as HTMLTextAreaElement).value)"
          />
        </div>
        <div class="flex flex-col gap-1.5">
          <label for="fm-rev" class="text-xs font-medium text-foreground">修谱记事</label>
          <textarea
            id="fm-rev"
            :value="fmDraft.revisionNotes"
            rows="3"
            class="tone-focus w-full resize-y rounded-tone-sm border border-border bg-background px-3 py-2 text-xs leading-relaxed text-foreground"
            @input="updateFmField('revisionNotes', ($event.target as HTMLTextAreaElement).value)"
          />
        </div>
      </template>

      <template v-else>
        <div class="flex flex-col gap-1.5">
          <label for="fm-editorial" class="text-xs font-medium text-foreground">凡例条目（每行一条）</label>
          <textarea
            id="fm-editorial"
            :value="fmDraft.editorialNotesText"
            rows="6"
            class="tone-focus w-full resize-y rounded-tone-sm border border-border bg-background px-3 py-2 text-xs leading-relaxed text-foreground"
            @input="updateFmField('editorialNotesText', ($event.target as HTMLTextAreaElement).value)"
          />
        </div>
      </template>

      <div class="flex items-center justify-between gap-2 pt-1">
        <Button
          variant="ghost"
          size="sm"
          class="tone-focus h-8 rounded-tone-sm px-2.5 text-xs text-destructive hover:bg-destructive/10"
          type="button"
          @click="emit('reset-front-matter')"
        >
          恢复默认生成
        </Button>
        <div class="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            class="tone-focus h-8 rounded-tone-sm px-3 text-xs"
            type="button"
            @click="emit('close-front-matter')"
          >
            取消
          </Button>
          <Button
            variant="default"
            size="sm"
            class="tone-focus h-8 rounded-tone-sm px-3 text-xs"
            type="button"
            @click="emit('save-front-matter')"
          >
            保存精修
          </Button>
        </div>
      </div>
    </div>
  </div>
</template>
