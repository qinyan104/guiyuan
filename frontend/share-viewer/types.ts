import type { PublicationData, PublicationSettings } from '../src/types/family'
import type { ThemeMode } from '../src/features/export/exportTheme'

export interface EncryptedPayload {
  v: number
  salt: string
  iv: string
  data: string
}

export interface ShareData {
  publication: PublicationData
  settings: Partial<PublicationSettings>
  themeVars: Record<string, string>
  svgMarkup: string
  defaultTheme?: ThemeMode
}

export interface ViewportInteraction {
  focusPersonCard: (personId: string) => void
  fitToView: () => void
}

export type ViewMode = 'tree' | 'directory'
export type SetViewMode = (mode: ViewMode) => void
