// 淺色／深色模式：伺服器為準，localStorage 只做首次繪製前的快取，避免重新整理閃爍。
// 共用狀態以 useSyncExternalStore 訂閱，任何元件切換都會同步更新 html.dark。
import { useSyncExternalStore } from 'react'
import { patchPreferences } from '../api/preferences'

export type Theme = 'light' | 'dark'

export const THEME_STORAGE_KEY = 'unidays-theme'

const listeners = new Set<() => void>()
let currentTheme: Theme | null = null
let userTouched = false

function readSavedTheme(): Theme | null {
  try {
    const value = window.localStorage.getItem(THEME_STORAGE_KEY)
    return value === 'dark' || value === 'light' ? value : null
  } catch {
    return null
  }
}

function saveTheme(theme: Theme): void {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme)
  } catch {
    // 無法寫入 localStorage（例如隱私模式）時仍套用本次選擇。
  }
}

function applyTheme(theme: Theme): void {
  if (typeof document === 'undefined') return
  document.documentElement.classList.toggle('dark', theme === 'dark')
  document.documentElement.style.colorScheme = theme
}

export function initTheme(): Theme {
  const saved = readSavedTheme()
  const initial: Theme =
    saved ?? (document.documentElement.classList.contains('dark') ? 'dark' : 'light')
  currentTheme = initial
  applyTheme(initial)
  return initial
}

export function getTheme(): Theme {
  if (currentTheme === null) return initTheme()
  return currentTheme
}

export function setTheme(theme: Theme): void {
  userTouched = true
  currentTheme = theme
  applyTheme(theme)
  saveTheme(theme)
  for (const listener of listeners) listener()
  // 登入者同步到伺服器；未登入時 API 會回 401，仍保留本機快取。
  void patchPreferences({ theme }).catch(() => undefined)
}

/** 從伺服器載入偏好後套用；若使用者已在載入前手動切換，不要覆蓋。 */
export function hydrateTheme(theme: Theme): void {
  if (userTouched) return
  if (theme !== 'light' && theme !== 'dark') return
  const changed = currentTheme !== theme
  currentTheme = theme
  applyTheme(theme)
  saveTheme(theme)
  if (changed) {
    for (const listener of listeners) listener()
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useTheme(): readonly [Theme, (next: Theme) => void] {
  const theme = useSyncExternalStore<Theme>(subscribe, getTheme, () => 'light')
  return [theme, setTheme] as const
}
