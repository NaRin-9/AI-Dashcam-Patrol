import { createContext, useContext, useLayoutEffect, useState } from 'react'
import useMediaQuery from '@/hooks/useMediaQuery'

const AppearanceContext = createContext(null)
const storageKey = 'dashcam-appearance'
const fontStorageKey = 'dashcam-font-size'
const fontSizes = { small: 14, medium: 16, large: 18 }

function readPreference() {
  try {
    const value = localStorage.getItem(storageKey)
    if (value === 'light' || value === 'dark') return value
  } catch {
    // Storage may be unavailable in restricted browsing contexts.
  }
  return 'system'
}

export function AppearanceProvider({ children }) {
  const [preference, setPreference] = useState(readPreference)
  const [fontSize, setFontSize] = useState(() => {
    try {
      const value = localStorage.getItem(fontStorageKey)
      if (Object.hasOwn(fontSizes, value)) return value
    } catch {
      // Storage may be unavailable.
    }
    return 'medium'
  })
  const systemDark = useMediaQuery('(prefers-color-scheme: dark)')
  const resolvedTheme = preference === 'system' ? (systemDark ? 'dark' : 'light') : preference

  useLayoutEffect(() => {
    document.documentElement.dataset.appearance = resolvedTheme
    document.documentElement.dataset.fontSize = fontSize
  }, [resolvedTheme, fontSize])

  function changeFontSize(value) {
    if (!Object.hasOwn(fontSizes, value)) return
    setFontSize(value)
    try {
      localStorage.setItem(fontStorageKey, value)
    } catch {
      // The active tab can still apply the choice.
    }
  }

  function changePreference(value) {
    setPreference(value)
    try {
      localStorage.setItem(storageKey, value)
    } catch {
      // The active tab can still apply the choice.
    }
  }

  return (
    <AppearanceContext.Provider value={{ preference, resolvedTheme, changePreference, fontSize, changeFontSize, fontSizePx: fontSizes[fontSize] }}>
      {children}
    </AppearanceContext.Provider>
  )
}

export function useAppearance() {
  return useContext(AppearanceContext)
}
