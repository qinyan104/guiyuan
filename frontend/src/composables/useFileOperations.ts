import { nextTick, ref, shallowRef, type Ref } from 'vue'

import type { DraftGalleryPhoto, DraftPackage, Person, PublicationLayout } from '../types/family'
import {
  createStandalonePublicationSvg,
  rasterizeSvgToPngBlob,
  renderSvgToVectorPdfBlob,
  serializeSvg as serializeStandaloneSvg,
  type PngExportQuality,
} from '../features/export/publicationExport'
import { generateShareHtml } from '../features/export/shareHtmlExport'
import {
  createDraftPackage,
  createPortablePublication,
  parseDraftJson,
  serializeDraftPackage,
} from '../features/persistence/draftPersistence'
import {
  isNativeDraftFileAccessSupported,
  openDraftFileWithPicker,
  saveDraftFileWithPicker,
  writeDraftFile,
  type DraftFileHandle,
} from '../features/persistence/draftFileAccess'
import { formatValidationIssues } from '../features/validation/draftSchema'
import { uploadPhoto, getPhotoUrl } from '../api/photo'
import { addFamilyPhotoTag, listFamilyPhotos, uploadFamilyPhoto } from '../api/gallery'
import { fetchBinaryResource } from '../api/http'
import { layoutPublication } from '../lib/layout'
import { useUiStore, type ThemeMode } from '../stores/ui'

import type { PublicationStateReturn } from './usePublicationState'

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : '')
    reader.onerror = () => reject(reader.error ?? new Error('读取图片失败'))
    reader.readAsDataURL(blob)
  })
}

function extensionForImageMime(mime: string): string {
  const lower = mime.toLowerCase()
  if (lower.includes('png')) return 'png'
  if (lower.includes('webp')) return 'webp'
  if (lower.includes('gif')) return 'gif'
  if (lower.includes('bmp')) return 'bmp'
  if (lower.includes('avif')) return 'avif'
  return 'jpg'
}
interface FileOperationsDeps {
  pub: PublicationStateReturn
  statusMessage: Ref<string>
  errorMessage: Ref<string>
  getErrorMessage: (error: unknown, fallback: string) => string
  initializeHistoryBaseline: () => void
  markHistory: (label: string) => void
  canvasRef: Ref<{
    getSvgElement?: () => SVGSVGElement | null
    resetView?: () => void
    prepareForExport?: () => Promise<void>
    releaseExportLock?: () => void
  } | null>
  layout: PublicationStateReturn['layout']
  onImport?: () => void
  serverPublicationId: Ref<number | null>
}

export function useFileOperations(deps: FileOperationsDeps) {
  const {
    pub,
    statusMessage,
    errorMessage,
    getErrorMessage,
    initializeHistoryBaseline,
    markHistory,
    canvasRef,
    layout,
    serverPublicationId,
  } = deps

  const { publication, settings, selectedPersonId, replaceReactiveObject, getDefaultSelectedPersonId } = pub

  const onImport = deps.onImport

  const draftFileHandle = shallowRef<DraftFileHandle | null>(null)
  const draftFileName = ref('')
  const hasUnsavedFileChanges = ref(false)
  const isExporting = ref(false)
  const nativeFileAccessSupported = isNativeDraftFileAccessSupported()
  let isApplyingFileDraft = false

  async function runCanvasExport(fallback: string, task: () => Promise<void>): Promise<void> {
    if (isExporting.value) return
    isExporting.value = true
    errorMessage.value = ''
    try {
      await task()
    } catch (error) {
      console.error('[useFileOperations] export failed:', error)
      errorMessage.value = getErrorMessage(error, fallback)
      statusMessage.value = ''
    } finally {
      isExporting.value = false
    }
  }

  function getIsApplyingFileDraft(): boolean {
    return isApplyingFileDraft
  }

  /** 将 base64 Data URL 转换为 File 对象 */
  function base64DataUrlToFile(dataUrl: string, filename: string): File {
    const commaIndex = dataUrl.indexOf(',')
    if (commaIndex === -1) {
      throw new Error('无效的 Base64 图片数据')
    }
    const header = dataUrl.slice(0, commaIndex)
    const b64 = dataUrl.slice(commaIndex + 1)
    if (!header.includes(';base64') || !b64) {
      throw new Error('无效的 Base64 图片数据')
    }
    const mimeMatch = header.match(/:(.*?);/)
    const mime = mimeMatch?.[1] || 'image/jpeg'
    let binaryStr: string
    try {
      binaryStr = atob(b64)
    } catch {
      throw new Error('无效的 Base64 图片数据')
    }
    const bytes = new Uint8Array(binaryStr.length)
    for (let i = 0; i < binaryStr.length; i++) {
      bytes[i] = binaryStr.charCodeAt(i)
    }
    return new File([bytes], filename, { type: mime })
  }

  /**
   * 处理族谱数据中的 base64 头像：上传到服务器并替换为照片 URL。
   * 任一头像上传失败都抛错，由调用方中止导入，绝不静默清空头像。
   */
  async function processBase64AvatarsInDraft(
    draft: DraftPackage,
    pubId: number,
    onProgress?: (done: number, total: number) => void,
  ): Promise<void> {
    const people = draft.publication.people
    if (!people) return

    const entries = Object.entries(people).filter(([, p]: [string, unknown]) => {
      const person = p as Person
      return person.avatarUrl?.startsWith('data:')
    })

    if (entries.length === 0) return

    let done = 0
    for (const [personId, p] of entries) {
      const person = p as Person
      const avatarUrl = person.avatarUrl
      if (avatarUrl?.startsWith('data:')) {
        const file = base64DataUrlToFile(avatarUrl, `${personId}.jpg`)
        const photoId = await uploadPhoto(personId, pubId, file)
        person.avatarUrl = getPhotoUrl(photoId)
      }
      done++
      onProgress?.(done, entries.length)
    }
  }

  function sanitizeFileName(raw: string): string {
    return raw.replace(/[\\/:*?"<>|]/g, '-').trim() || 'Guiyuan-archive-preview'
  }

  function getPngExportLayout(): PublicationLayout {
    return layoutPublication(publication, { ...settings, zoom: 1 })
  }

  function getActiveTheme(explicitTheme?: ThemeMode): ThemeMode {
    if (explicitTheme) return explicitTheme
    try {
      const uiStore = useUiStore()
      if (uiStore?.currentTheme) return uiStore.currentTheme
    } catch {
      // Pinia may be unavailable in isolated tests; fall back to the DOM theme below.
    }
    if (typeof document !== 'undefined') {
      const attr = document.documentElement.getAttribute('data-theme') as ThemeMode
      if (attr) return attr
    }
    return 'pure'
  }

  async function createCurrentStandaloneSvg(
    exportLayout: PublicationLayout = layout.value,
    theme?: ThemeMode,
    pdfFriendly = false,
  ): Promise<SVGSVGElement | null> {
    const activeTheme = getActiveTheme(theme)
    // 方案一安全锁：导出前强制渲染全部节点，防止视口裁剪导致导出残缺
    await canvasRef.value?.prepareForExport?.()
    const svgElement = canvasRef.value?.getSvgElement?.()
    if (!svgElement || exportLayout.cards.length === 0 || exportLayout.width <= 0 || exportLayout.height <= 0) {
      canvasRef.value?.releaseExportLock?.()
      return null
    }
    try {
      return await createStandalonePublicationSvg({
        svgElement,
        layout: exportLayout,
        title: (publication.title ?? '').trim() || '归源档案预览',
        theme: activeTheme,
        pdfFriendly,
      })
    } finally {
      canvasRef.value?.releaseExportLock?.()
    }
  }

  async function serializeCurrentSvg(theme?: ThemeMode): Promise<string | null> {
    const svg = await createCurrentStandaloneSvg(layout.value, theme)
    if (!svg) return null
    return serializeStandaloneSvg(svg)
  }

  function downloadTextFile(fileName: string, content: string, type: string) {
    const blob = new Blob([content], { type })
    downloadBlobFile(fileName, blob)
  }

  function downloadBlobFile(fileName: string, blob: Blob) {
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = fileName
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 0)
  }

  function createCurrentDraftJson(): string {
    return serializeDraftPackage(createDraftPackage(publication, settings))
  }

  function getSuggestedDraftFileName(): string {
    const rawName = draftFileName.value.trim() || sanitizeFileName(publication.title)
    return rawName.toLowerCase().endsWith('.json') ? rawName : `${rawName}.json`
  }

  function shouldReplaceCurrentDraft(action = '导入文件'): boolean {
    if (serverPublicationId.value) {
      return window.confirm(
        `${action}会完整替换当前族谱“${publication.title || '未命名族谱'}”，并自动保存到服务器。确定继续吗？`,
      )
    }
    if (!hasUnsavedFileChanges.value) return true
    return window.confirm('当前草稿还有未保存到文件的修改，继续打开其他文件会覆盖当前内容。是否继续？')
  }

  function applyFileDraft(
    draft: DraftPackage,
    options: {
      fileName?: string
      handle?: DraftFileHandle | null
      statusMessage: string
    },
  ) {
    isApplyingFileDraft = true
    if (serverPublicationId.value) {
      markHistory(`导入文件 · ${options.fileName || 'JSON'}`)
    }
    replaceReactiveObject(publication, draft.publication)
    replaceReactiveObject(settings, draft.settings)
    selectedPersonId.value = getDefaultSelectedPersonId(draft.publication)
    draftFileHandle.value = options.handle ?? null
    draftFileName.value = options.fileName ?? ''
    hasUnsavedFileChanges.value = false
    errorMessage.value = ''
    statusMessage.value = options.statusMessage
    if (!serverPublicationId.value) initializeHistoryBaseline()
    canvasRef.value?.resetView?.()
    onImport?.()
    void nextTick(() => {
      isApplyingFileDraft = false
    })
  }

  /**
   * 处理便携草稿里内嵌的相册照片：逐张上传到当前族谱并恢复人物标签。
   * 照片追加到当前族谱的相册中（不删除原有相册照片）；任何一张失败都抛错中止导入。
   */
  async function processDraftGalleryPhotos(
    draft: DraftPackage,
    pubId: number,
    onProgress?: (done: number, total: number) => void,
  ): Promise<void> {
    const photos = draft.galleryPhotos ?? []
    let done = 0
    for (const photo of photos) {
      const mime = photo.mimeType || photo.dataUrl.slice(5).split(';')[0] || 'image/png'
      const file = base64DataUrlToFile(photo.dataUrl, `gallery-${done + 1}.${extensionForImageMime(mime)}`)
      const uploaded = await uploadFamilyPhoto(pubId, {
        file,
        title: photo.title,
        takenYear: photo.takenYear,
        takenDate: photo.takenDate,
        location: photo.location,
        story: photo.story,
      })
      for (const tag of photo.tags) {
        await addFamilyPhotoTag(pubId, uploaded.id, {
          personId: tag.personId,
          personName: tag.personName,
          posX: tag.posX,
          posY: tag.posY,
        })
      }
      done++
      onProgress?.(done, photos.length)
    }
  }

  async function uploadDraftBase64AvatarsIfNeeded(draft: DraftPackage): Promise<boolean> {
    const pubId = serverPublicationId.value
    if (!pubId) return true
    const people = draft.publication.people
    const base64Count = people
      ? Object.values(people).filter((p: unknown) => (p as Person).avatarUrl?.startsWith('data:')).length
      : 0
    const galleryCount = draft.galleryPhotos?.length ?? 0
    if (base64Count === 0 && galleryCount === 0) return true

    try {
      if (base64Count > 0) {
        statusMessage.value = `正在处理 ${base64Count} 张头像图片...`
        await processBase64AvatarsInDraft(draft, pubId, (done, total) => {
          statusMessage.value = `正在处理头像图片 (${done}/${total})...`
        })
      }
      if (galleryCount > 0) {
        statusMessage.value = `正在导入 ${galleryCount} 张相册照片...`
        await processDraftGalleryPhotos(draft, pubId, (done, total) => {
          statusMessage.value = `正在导入相册照片 (${done}/${total})...`
        })
      }
      return true
    } catch (error) {
      // 上传失败必须中止导入，当前族谱保持不变，避免头像被清除后自动保存覆盖服务器数据。
      errorMessage.value = `导入已取消：${getErrorMessage(error, '头像或相册照片上传失败')}。当前族谱未作任何修改。`
      statusMessage.value = ''
      return false
    }
  }

  async function openDraftFile() {
    if (!nativeFileAccessSupported) return

    try {
      const openedDraft = await openDraftFileWithPicker()
      if (!openedDraft) return
      if (!shouldReplaceCurrentDraft()) return

      const parsed = parseDraftJson(openedDraft.content)
      if (!parsed.ok) {
        errorMessage.value = formatValidationIssues(parsed.issues)
        statusMessage.value = ''
        return
      }

      const uploaded = await uploadDraftBase64AvatarsIfNeeded(parsed.value)
      if (!uploaded) return

      applyFileDraft(parsed.value, {
        fileName: openedDraft.name,
        handle: openedDraft.handle,
        statusMessage: `Opened file: ${openedDraft.name}`,
      })
    } catch (error) {
      errorMessage.value = getErrorMessage(error, '打开文件失败。')
      statusMessage.value = ''
    }
  }

  async function saveDraftFile(forceSaveAs = false) {
    const content = createCurrentDraftJson()
    const suggestedName = getSuggestedDraftFileName()

    try {
      if (draftFileHandle.value && !forceSaveAs) {
        await writeDraftFile(draftFileHandle.value, content)
        draftFileName.value = draftFileHandle.value.name || suggestedName
        hasUnsavedFileChanges.value = false
        errorMessage.value = ''
        statusMessage.value = `Saved to file: ${draftFileName.value}`
        return
      }

      if (nativeFileAccessSupported) {
        const nextHandle = await saveDraftFileWithPicker(suggestedName, content)
        if (!nextHandle) return
        draftFileHandle.value = nextHandle
        draftFileName.value = nextHandle.name || suggestedName
        hasUnsavedFileChanges.value = false
        errorMessage.value = ''
        statusMessage.value = `Saved to file: ${draftFileName.value}`
        return
      }

      downloadTextFile(suggestedName, content, 'application/json;charset=utf-8')
      draftFileHandle.value = null
      draftFileName.value = suggestedName
      hasUnsavedFileChanges.value = false
      errorMessage.value = ''
      statusMessage.value = `Downloaded file: ${suggestedName}`
    } catch (error) {
      errorMessage.value = getErrorMessage(error, '保存文件失败。')
      statusMessage.value = ''
    }
  }

  function downloadSvg(theme?: ThemeMode) {
    return runCanvasExport('导出 SVG 失败。', async () => {
      statusMessage.value = '正在导出 SVG...'
      const serialized = await serializeCurrentSvg(theme)
      if (!serialized) {
        errorMessage.value = '当前画布没有可导出的SVG。'
        statusMessage.value = ''
        return
      }
      downloadTextFile(`${sanitizeFileName(publication.title)}.svg`, serialized, 'image/svg+xml;charset=utf-8')
      statusMessage.value = 'SVG 已下载。'
    })
  }

  function downloadPng(options?: ThemeMode | { theme?: ThemeMode; quality?: PngExportQuality }) {
    const targetTheme = typeof options === 'string' ? options : options?.theme
    const quality = typeof options === 'object' && options?.quality ? options.quality : 'hd'
    const activeTheme = getActiveTheme(targetTheme)

    return runCanvasExport('导出 PNG 失败。', async () => {
      statusMessage.value = '正在导出 PNG...'
      const exportLayout = getPngExportLayout()
      const svg = await createCurrentStandaloneSvg(exportLayout, activeTheme)
      if (!svg) {
        errorMessage.value = '当前画布没有可导出的内容。'
        statusMessage.value = ''
        return
      }
      const blob = await rasterizeSvgToPngBlob(svg, exportLayout, { quality })
      downloadBlobFile(`${sanitizeFileName(publication.title)}.png`, blob)
      statusMessage.value = 'PNG 已下载。'
    })
  }

  /** 把当前族谱的相册照片（含标签）转成可内嵌到 JSON 草稿的 data URL，供换设备/换端迁移。 */
  async function collectPortableGalleryPhotos(pubId: number): Promise<DraftGalleryPhoto[]> {
    const items = await listFamilyPhotos(pubId)
    const failures: string[] = []
    const photos: DraftGalleryPhoto[] = []
    for (const item of items) {
      try {
        const blob = await fetchBinaryResource(item.imageUrl)
        const dataUrl = await blobToDataUrl(blob)
        photos.push({
          title: item.title,
          takenYear: item.takenYear,
          takenDate: item.takenDate ?? '',
          location: item.location ?? '',
          story: item.story ?? '',
          mimeType: blob.type || 'image/png',
          dataUrl,
          tags: (item.tags || []).map(tag => ({
            personId: tag.personId,
            personName: tag.personName,
            posX: tag.posX,
            posY: tag.posY,
          })),
        })
      } catch {
        failures.push(item.title || `#${item.id}`)
      }
    }
    if (failures.length > 0) {
      const preview = failures.slice(0, 5).join('、') + (failures.length > 5 ? ` 等 ${failures.length} 张` : '')
      throw new Error(`以下相册照片无法内嵌：${preview}。请确认照片可以访问后重试。`)
    }
    return photos
  }

  async function exportJson() {
    statusMessage.value = '正在导出JSON...'
    try {
      const portablePub = await createPortablePublication(publication)
      const draft = createDraftPackage(portablePub, settings)
      const pubId = serverPublicationId.value
      if (pubId) {
        const galleryPhotos = await collectPortableGalleryPhotos(pubId)
        if (galleryPhotos.length > 0) draft.galleryPhotos = galleryPhotos
      }
      downloadTextFile(
        `${sanitizeFileName(publication.title)}.json`,
        serializeDraftPackage(draft),
        'application/json;charset=utf-8',
      )
      statusMessage.value = '已导出包含照片的 JSON 包（含人物头像与相册照片）。'
      errorMessage.value = ''
    } catch (err) {
      errorMessage.value = getErrorMessage(err, '导出失败')
      statusMessage.value = ''
    }
  }

  async function importDraftFromFileEvent(event: Event) {
    const input = event.target as HTMLInputElement
    const file = input.files?.[0]
    input.value = ''
    if (!file) return
    if (!shouldReplaceCurrentDraft()) return

    let content: string
    try {
      content = await file.text()
    } catch (error) {
      errorMessage.value = getErrorMessage(error, '读取文件失败。')
      statusMessage.value = ''
      return
    }

    const parsed = parseDraftJson(content)
    if (!parsed.ok) {
      errorMessage.value = formatValidationIssues(parsed.issues)
      statusMessage.value = ''
      return
    }

    const draft = parsed.value
    const uploaded = await uploadDraftBase64AvatarsIfNeeded(draft)
    if (!uploaded) return

    applyFileDraft(draft, {
      fileName: file.name,
      handle: null,
      statusMessage: `已导入文件：${file.name}`,
    })
  }

  function exportShareHtml(options?: string | { password?: string; theme?: ThemeMode }) {
    const password = typeof options === 'string' ? options : options?.password
    const targetTheme = typeof options === 'object' ? options?.theme : undefined
    const activeTheme = getActiveTheme(targetTheme)

    return runCanvasExport('生成分享页面失败。', async () => {
      statusMessage.value = '正在生成分享页面...'
      const standaloneSvg = await createCurrentStandaloneSvg(undefined, activeTheme)
      if (!standaloneSvg) {
        errorMessage.value = '当前画布没有可导出的内容。'
        statusMessage.value = ''
        return
      }

      const html = await generateShareHtml({
        publication,
        settings,
        standaloneSvg,
        password: password || undefined,
        theme: activeTheme,
        onProgress: (_stage, percent) => {
          statusMessage.value = `正在生成分享页面... ${percent}%`
        },
      })

      const fileName = `${sanitizeFileName(publication.title)}-分享.html`
      downloadTextFile(fileName, html, 'text/html;charset=utf-8')
      statusMessage.value = '分享页面已生成并下载。'
    })
  }

  function exportPdf(options?: { theme?: ThemeMode }) {
    const activeTheme = getActiveTheme(options?.theme)
    return runCanvasExport('导出无损 PDF 失败。', async () => {
      statusMessage.value = '正在生成无损矢量 PDF（首次需加载中文字体）...'
      const standaloneSvg = await createCurrentStandaloneSvg(layout.value, activeTheme, true)
      if (!standaloneSvg) {
        errorMessage.value = '当前画布没有可导出的内容。'
        statusMessage.value = ''
        return
      }
      const pdfBlob = await renderSvgToVectorPdfBlob(standaloneSvg, layout.value)
      downloadBlobFile(`${sanitizeFileName(publication.title)}.pdf`, pdfBlob)
      statusMessage.value = '无损矢量 PDF 已生成并下载。'
    })
  }

  return {
    draftFileHandle,
    draftFileName,
    hasUnsavedFileChanges,
    isExporting,
    nativeFileAccessSupported,
    getIsApplyingFileDraft,
    sanitizeFileName,
    shouldReplaceCurrentDraft,
    openDraftFile,
    saveDraftFile,
    downloadSvg,
    downloadPng,
    exportJson,
    exportShareHtml,
    exportPdf,
    importDraftFromFileEvent,
  }
}
