import type { EncryptedPayload, ShareData } from './types'
import type { ThemeMode } from '../src/features/export/exportTheme'
import { decryptPayload } from './crypto'
import { getElement } from './dom'
import { setupCardClick, setupClosePanel } from './detailDrawer'
import { renderDirectory, setupSearch, setupViewSwitch } from './directory'
import { setupLayoutPanel } from './layoutPanel'
import { renderPublicationMetadata, setupHeaderToggle } from './metadata'
import { setupThemeSwitcher } from './theme'
import { setupInteraction } from './viewport'

// The exporter supplies these values inside the same script scope as this bundle.
declare const DATA_JSON: string | null
declare const ENCRYPTED_BLOB: EncryptedPayload | null
declare const DEFAULT_THEME: ThemeMode

function init(data: ShareData): void {
  const camera = getElement('tree-camera')
  const viewport = getElement('tree-viewport')
  renderPublicationMetadata(data)
  camera.innerHTML = data.svgMarkup
  getElement('app').style.display = 'flex'
  setupThemeSwitcher(data.defaultTheme || DEFAULT_THEME)
  const interaction = setupInteraction(viewport, camera)
  setupLayoutPanel(data, camera)
  renderDirectory(data)
  const setMode = setupViewSwitch(interaction)
  setupSearch(data, interaction, setMode)
  setupCardClick(viewport, data)
  setupClosePanel()
  setupHeaderToggle()
}

function start(): void {
  const encryptedBlob = ENCRYPTED_BLOB
  if (encryptedBlob) {
    const gate = getElement('password-gate')
    const input = getElement<HTMLInputElement>('pwd-input')
    const submit = getElement<HTMLButtonElement>('pwd-submit')
    const error = getElement('pwd-error')
    gate.style.display = 'flex'
    submit.addEventListener('click', async () => {
      if (!input.value) {
        error.textContent = '请输入密码'
        return
      }
      error.textContent = '解密中...'
      try {
        const json = await decryptPayload(encryptedBlob, input.value)
        const data: ShareData = JSON.parse(json)
        gate.style.display = 'none'
        init(data)
      } catch {
        error.textContent = '密码错误或文件已损坏'
      }
    })
    input.addEventListener('keydown', event => {
      if (event.key === 'Enter') submit.click()
    })
  } else if (DATA_JSON !== null) {
    init(JSON.parse(DATA_JSON) as ShareData)
  }
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true })
else start()
