import type { ThemeMode } from '../src/features/export/exportTheme'

const themeNames: Record<ThemeMode, string> = {
  paper: '经典 · 宣纸',
  slate: '素白 · 黛蓝',
  pure: '纸白 · 徽墨',
  pine: '宣白 · 松绿',
  dark: '玄墨 · 霁蓝',
}

function isTheme(value: string | null): value is ThemeMode {
  return value !== null && Object.keys(themeNames).includes(value)
}

export function setupThemeSwitcher(initialTheme: ThemeMode): void {
  const button = document.getElementById('theme-btn')
  const menu = document.getElementById('theme-menu')
  const name = document.getElementById('current-theme-name')
  const dot = document.getElementById('current-theme-dot')

  function applyTheme(value: string | null): void {
    const theme = isTheme(value) ? value : isTheme(initialTheme) ? initialTheme : 'paper'
    document.documentElement.setAttribute('data-theme', theme)
    const svg = document.querySelector('#tree-camera svg')
    svg?.setAttribute('data-theme', theme)
    svg?.setAttribute('class', `publication-svg theme-${theme}`)
    if (name) name.textContent = themeNames[theme]
    const optionDot = document.querySelector<HTMLElement>(`.theme-option[data-theme-id="${theme}"] .theme-dot`)
    if (dot && optionDot) dot.style.background = optionDot.style.background
    document.querySelectorAll('.theme-option').forEach(option => {
      option.classList.toggle('active', option.getAttribute('data-theme-id') === theme)
    })
    try {
      localStorage.setItem('guiyuan:share-theme', theme)
    } catch {
      // Storage can be unavailable for local files or private browsing.
    }
  }

  let savedTheme: string | null = null
  try {
    savedTheme = localStorage.getItem('guiyuan:share-theme')
  } catch {
    // Fall back to the theme embedded in the share.
  }
  applyTheme(savedTheme || initialTheme || 'paper')
  if (!button || !menu) return
  button.addEventListener('click', event => {
    event.stopPropagation()
    menu.classList.toggle('show')
  })
  document.addEventListener('click', () => menu.classList.remove('show'))
  document.querySelectorAll('.theme-option').forEach(option => {
    option.addEventListener('click', event => {
      event.stopPropagation()
      applyTheme(option.getAttribute('data-theme-id'))
      menu.classList.remove('show')
    })
  })
}
