import { ref, type ComputedRef } from 'vue'

export function sanitizeBookFileName(value: string): string {
  return value.replace(/[\\/:*?"<>|$`!\r\n]/g, '-').trim() || '族谱'
}

export function useBookExportActions(fileName: ComputedRef<string>) {
  const message = ref('')
  const actionError = ref('')

  function clearFeedback() {
    message.value = ''
    actionError.value = ''
  }

  function downloadTextFile(extension: string, content: string, mimeType: string, successText: string) {
    if (!content) return
    clearFeedback()
    try {
      const url = URL.createObjectURL(new Blob([content], { type: mimeType }))
      const link = window.document.createElement('a')
      try {
        link.href = url
        link.download = `${fileName.value}.${extension}`
        window.document.body.appendChild(link)
        link.click()
      } finally {
        link.remove()
        window.setTimeout(() => URL.revokeObjectURL(url), 0)
      }
      message.value = successText
    } catch {
      actionError.value = '文件下载失败，请检查浏览器下载权限后重试。'
    }
  }

  async function copyTextContent(content: string, successText: string, fallbackText: string) {
    if (!content) return
    clearFeedback()
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable')
      await navigator.clipboard.writeText(content)
      message.value = successText
    } catch {
      actionError.value = fallbackText
    }
  }

  function printPreviewFrame(frame: HTMLIFrameElement | null, fallbackHint: string) {
    clearFeedback()
    try {
      const printWindow = frame?.contentWindow
      if (!printWindow || typeof printWindow.print !== 'function') throw new Error('Print unavailable')
      printWindow.focus()
      printWindow.print()
      message.value = '已请求打开打印窗口；如未弹出，请下载后用浏览器打开打印。'
    } catch {
      actionError.value = fallbackHint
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
