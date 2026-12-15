import { defineStore } from 'pinia'
import { ref, computed, watchEffect } from 'vue'

export type ThemeMode = 'paper' | 'slate' | 'pure' | 'pine' | 'dark'

export interface ThemeOption {
  id: ThemeMode
  name: string
  desc: string
  bgPreview: string
  cardPreview: string
  accentColor: string
  textColor: string
}

export const THEME_PRESETS: ThemeOption[] = [
  {
    id: 'pure',
    name: '极简 · 纯白',
    desc: '微灰画布与纯白卡片，锐利纯黑高对比默认工作台',
    bgPreview: '#FAFAFA',
    cardPreview: '#FFFFFF',
    accentColor: '#09090B',
    textColor: '#09090B',
  },
  {
    id: 'paper',
    name: '经典 · 宣纸',
    desc: '典雅温润宣纸底色，矿物朱砂点缀',
    bgPreview: '#F9F8F4',
    cardPreview: '#FFFFFF',
    accentColor: '#B83B2A',
    textColor: '#22201E',
  },
  {
    id: 'slate',
    name: '素白 · 黛蓝',
    desc: '冷白与黛蓝，清晰沉静的档案工作台',
    bgPreview: '#F5F7FA',
    cardPreview: '#FFFFFF',
    accentColor: '#405E85',
    textColor: '#252D3A',
  },
  {
    id: 'pine',
    name: '宣白 · 松绿',
    desc: '柔和宣白与松绿，安静整理家族记忆',
    bgPreview: '#F7F8F6',
    cardPreview: '#FFFFFF',
    accentColor: '#14532D',
    textColor: '#161D17',
  },
  {
    id: 'dark',
    name: '玄墨 · 霁蓝',
    desc: '深墨底色与星夜霁蓝，清邃静谧夜读护眼',
    bgPreview: '#0C0C0B',
    cardPreview: '#161513',
    accentColor: '#437EEB',
    textColor: '#E3E1DB',
  },
]

const THEME_STORAGE_KEY = 'guiyuan:theme'
const OLD_DARK_STORAGE_KEY = 'guiyuan:dark-mode'
const DARK_CLASS = 'dark'

function loadPreference(): ThemeMode {
  try {
    const themeStored = localStorage.getItem(THEME_STORAGE_KEY)
    const preset = THEME_PRESETS.find(({ id }) => id === themeStored)
    if (preset) return preset.id
    const oldDarkStored = localStorage.getItem(OLD_DARK_STORAGE_KEY)
    if (oldDarkStored !== null) {
      return oldDarkStored === 'true' ? 'dark' : 'pure'
    }
  } catch {
    /* ignore */
  }

  return globalThis.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'pure'
}

function apply(theme: ThemeMode) {
  const root = document.documentElement
  root.setAttribute('data-theme', theme)
  if (theme === 'dark') {
    root.classList.add(DARK_CLASS)
  } else {
    root.classList.remove(DARK_CLASS)
  }
}

export const useUiStore = defineStore('ui', () => {
  const currentTheme = ref<ThemeMode>(loadPreference())
  const isDark = computed(() => currentTheme.value === 'dark')
  const settingsDialogOpen = ref(false)

  // 初始应用
  apply(currentTheme.value)

  // 响应式同步
  watchEffect(() => {
    apply(currentTheme.value)
    try {
      localStorage.setItem(THEME_STORAGE_KEY, currentTheme.value)
      localStorage.setItem(OLD_DARK_STORAGE_KEY, String(currentTheme.value === 'dark'))
    } catch {
      /* ignore */
    }
  })

  function setTheme(theme: ThemeMode) {
    currentTheme.value = theme
  }

  function toggle() {
    currentTheme.value = currentTheme.value === 'dark' ? 'pure' : 'dark'
  }

  function setDark(value: boolean) {
    currentTheme.value = value ? 'dark' : 'pure'
  }

  function openSettingsDialog() {
    settingsDialogOpen.value = true
  }

  function closeSettingsDialog() {
    settingsDialogOpen.value = false
  }

  return {
    currentTheme,
    isDark,
    settingsDialogOpen,
    setTheme,
    toggle,
    setDark,
    openSettingsDialog,
    closeSettingsDialog,
    THEME_PRESETS,
  }
})
