import { onBeforeUnmount, ref, type ComputedRef } from 'vue'

export function sanitizeBookFileName(value: string): string {
  return value.replace(/[\\/:*?"<>|$`!\r\n]/g, '-').trim() || '族谱'
}

const FEEDBACK_AUTO_DISMISS_MS = 3200

export function useBookExportActions(fileName: ComputedRef<string>) {
  const message = ref('')
  const actionError = ref('')
  let dismissTimer: number | null = null

  function clearFeedback() {
    if (dismissTimer) {
      clearTimeout(dismissTimer)
      dismissTimer = null
    }
    message.value = ''
    actionError.value = ''
  }

  function showMessage(text: string) {
    clearFeedback()
    message.value = text
    dismissTimer = window.setTimeout(() => {
      message.value = ''
      dismissTimer = null
    }, FEEDBACK_AUTO_DISMISS_MS)
  }

  function showError(text: string) {
    clearFeedback()
    actionError.value = text
    dismissTimer = window.setTimeout(() => {
      actionError.value = ''
      dismissTimer = null
    }, FEEDBACK_AUTO_DISMISS_MS + 1200)
  }

  onBeforeUnmount(() => {
    if (dismissTimer) clearTimeout(dismissTimer)
  })

  function downloadTextFile(
    extension: string,
    content: string,
    mimeType: string,
    successText: string,
    suffix = '',
  ) {
    if (!content) return
    clearFeedback()
    try {
      const url = URL.createObjectURL(new Blob([content], { type: mimeType }))
      const link = window.document.createElement('a')
      try {
        link.href = url
        link.download = `${fileName.value}${suffix}.${extension}`
        window.document.body.appendChild(link)
        link.click()
      } finally {
        link.remove()
        window.setTimeout(() => URL.revokeObjectURL(url), 0)
      }
      showMessage(successText)
    } catch {
      showError('文件下载失败，请检查浏览器下载权限后重试。')
    }
  }

  async function copyTextContent(content: string, successText: string, fallbackText: string) {
    if (!content) return
    clearFeedback()
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable')
      await navigator.clipboard.writeText(content)
      showMessage(successText)
    } catch {
      showError(fallbackText)
    }
  }

  function printPreviewFrame(frame: HTMLIFrameElement | null, fallbackHint: string) {
    clearFeedback()
    try {
      const printWindow = frame?.contentWindow
      if (!printWindow || typeof printWindow.print !== 'function') throw new Error('Print unavailable')
      printWindow.focus()
      printWindow.print()
      showMessage('已请求打开打印窗口；如未弹出，请下载 HTML 后用浏览器打开打印。')
    } catch {
      showError(fallbackHint)
    }
  }

  return {
    message,
    actionError,
    clearFeedback,
    downloadTextFile,
    copyTextContent,
    printPreviewFrame,
  }
}
