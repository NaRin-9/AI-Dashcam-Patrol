import { createContext, useContext, useLayoutEffect, useState } from 'react'
import { ConfigProvider, theme } from 'antd'
import useMediaQuery from '@/hooks/useMediaQuery'

const AppearanceContext = createContext(null)
const storageKey = 'dashcam-appearance'
const themes = {
  light: { algorithm: theme.defaultAlgorithm },
  dark: { algorithm: theme.darkAlgorithm },
}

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
  const systemDark = useMediaQuery('(prefers-color-scheme: dark)')
  const resolvedTheme = preference === 'system' ? (systemDark ? 'dark' : 'light') : preference
  const antdTheme = themes[resolvedTheme]

  useLayoutEffect(() => {
    document.documentElement.dataset.appearance = resolvedTheme
    ConfigProvider.config({
      holderRender: (content) => <ConfigProvider theme={antdTheme}>{content}</ConfigProvider>,
    })
  }, [resolvedTheme, antdTheme])

  function changePreference(value) {
    setPreference(value)
    try {
      localStorage.setItem(storageKey, value)
    } catch {
      // The active tab can still apply the choice.
    }
  }

  return (
    <AppearanceContext.Provider value={{ preference, resolvedTheme, changePreference }}>
      <ConfigProvider theme={antdTheme}>{children}</ConfigProvider>
    </AppearanceContext.Provider>
  )
}

export function useAppearance() {
  return useContext(AppearanceContext)
}
