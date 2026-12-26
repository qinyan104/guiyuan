<script setup lang="ts">
import { computed, ref } from 'vue'
import type { PublicationData, PublicationSettings } from '@guiyuan/core'
import {
  buildPublicationMarkdownDraft,
  buildPublicationSvg,
  buildStandaloneHtmlShare,
  serializeDraftPackage,
} from '../domain/exporters'

const props = defineProps<{
  publication: PublicationData
  settings: PublicationSettings
}>()

const redactLiving = ref(true)
const statusText = ref('')

const markdownPreview = computed(() => buildPublicationMarkdownDraft(props.publication))

function downloadText(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  statusText.value = `已导出：${filename}`
}

function safeTitle(): string {
  return (props.publication.title || '归源族谱').replace(/[\\/:*?"<>|]/g, '_')
}

function exportSvg() {
  const svg = buildPublicationSvg(props.publication, props.settings, { redactLiving: redactLiving.value })
  downloadText(`${safeTitle()}.svg`, svg, 'image/svg+xml;charset=utf-8')
}

function exportHtmlShare() {
  const html = buildStandaloneHtmlShare(props.publication, props.settings, { redactLiving: redactLiving.value })
  downloadText(`${safeTitle()}-只读分享.html`, html, 'text/html;charset=utf-8')
}

function exportMarkdown() {
  downloadText(`${safeTitle()}-世系书稿.md`, markdownPreview.value, 'text/markdown;charset=utf-8')
}

function exportJsonPackage() {
  const json = serializeDraftPackage(props.publication, props.settings)
  downloadText(`${safeTitle()}.guiyuan.json`, json, 'application/json;charset=utf-8')
}
</script>

<template>
  <div class="export-wrap">
    <section class="export-card">
      <div class="card-head">
        <div>
          <h3>导出与数据互通</h3>
          <p class="muted">支持高清矢量图、微信直发独立只读 HTML、Markdown 书稿，以及与 Web 版完全互通的数据包。</p>
        </div>
        <label class="privacy-toggle">
          <input v-model="redactLiving" type="checkbox" />
          <span>导出 SVG / 分享 HTML 时自动对在世成员隐私脱敏</span>
        </label>
      </div>

      <div class="export-actions">
        <button class="btn btn-primary" type="button" @click="exportHtmlShare">导出独立只读 HTML（发给家人）</button>
        <button class="btn" type="button" @click="exportSvg">导出高清 SVG 矢量图</button>
        <button class="btn" type="button" @click="exportMarkdown">导出 Markdown 世系书稿</button>
        <button class="btn" type="button" @click="exportJsonPackage">导出 .guiyuan.json（Web 版互通）</button>
      </div>

      <p v-if="statusText" class="status-note">{{ statusText }}</p>
    </section>

    <section class="preview-card">
      <h4>Markdown 世系书稿预览</h4>
      <pre class="md-preview">{{ markdownPreview }}</pre>
    </section>
  </div>
</template>

<style scoped>
.export-wrap {
  flex: 1;
  padding: 24px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.export-card,
.preview-card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 12px;
  padding: 18px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.card-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
}

.card-head h3,
.preview-card h4 {
  margin: 0;
  font-size: 15px;
}

.muted {
  margin: 4px 0 0;
  font-size: 12px;
  color: var(--text-muted);
}

.privacy-toggle {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  cursor: pointer;
}

.export-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
}

.status-note {
  margin: 0;
  font-size: 12px;
  color: var(--accent-male);
}

.md-preview {
  margin: 0;
  padding: 14px;
  border-radius: 8px;
  background: var(--bg-subtle);
  border: 1px solid var(--border);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px;
  line-height: 1.6;
  white-space: pre-wrap;
  max-height: 420px;
  overflow-y: auto;
}
</style>
