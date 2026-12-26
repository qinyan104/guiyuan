import { defineStore } from 'pinia'
import { ref, computed, watchEffect } from 'vue'
import { getMyAccount } from '../api/profile'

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
    accentColor: '#D0342C',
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
    name: '玄墨 · 极简',
    desc: '纯黑底色与纯白强调，与纯白主题成对的极简夜间工作台',
    bgPreview: '#09090B',
    cardPreview: '#141416',
    accentColor: '#FAFAFA',
    textColor: '#E4E4E7',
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

  return 'pure'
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
  const currentAvatarUrl = ref('')
  const avatarLoaded = ref(false)
  let avatarLoadPromise: Promise<void> | null = null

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

  function setCurrentAvatarUrl(url: string, bustCacheTimestamp?: number) {
    const clean = url?.trim() ?? ''
    if (!clean) {
      currentAvatarUrl.value = ''
      return
    }
    currentAvatarUrl.value = bustCacheTimestamp ? `${clean}?t=${bustCacheTimestamp}` : clean
    avatarLoaded.value = true
  }

  async function loadCurrentAccountAvatar(force = false) {
    if (avatarLoaded.value && !force) return
    if (avatarLoadPromise) return avatarLoadPromise
    avatarLoadPromise = getMyAccount()
      .then(account => {
        if (account.avatarUrl) {
          currentAvatarUrl.value = account.avatarUrl
        }
        avatarLoaded.value = true
      })
      .catch(() => {
        /* ignore avatar bootstrap errors */
      })
      .finally(() => {
        avatarLoadPromise = null
      })
    return avatarLoadPromise
  }

  function resetCurrentAvatar() {
    currentAvatarUrl.value = ''
    avatarLoaded.value = false
    avatarLoadPromise = null
  }

  return {
    currentTheme,
    isDark,
    settingsDialogOpen,
    currentAvatarUrl,
    setTheme,
    toggle,
    setDark,
    openSettingsDialog,
    closeSettingsDialog,
    setCurrentAvatarUrl,
    loadCurrentAccountAvatar,
    resetCurrentAvatar,
    THEME_PRESETS,
  }
})
