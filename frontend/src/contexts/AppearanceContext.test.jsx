// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import { AppearanceProvider, useAppearance } from './AppearanceContext'

vi.mock('@/hooks/useMediaQuery', () => ({ default: () => true }))

let appearance
function Reader() {
  appearance = useAppearance()
  return <span>{appearance.preference}/{appearance.resolvedTheme}/{appearance.fontSize}/{appearance.fontSizePx}</span>
}

afterEach(() => {
  cleanup()
  localStorage.clear()
  delete document.documentElement.dataset.appearance
  delete document.documentElement.dataset.fontSize
  vi.restoreAllMocks()
})

it('uses system theme and medium font by default', () => {
  render(<AppearanceProvider><Reader /></AppearanceProvider>)
  expect(screen.getByText('system/dark/medium/16')).toBeTruthy()
  expect(document.documentElement.dataset.appearance).toBe('dark')
  expect(document.documentElement.dataset.fontSize).toBe('medium')
})

it('restores saved preferences and applies changes to storage and document', () => {
  localStorage.setItem('dashcam-appearance', 'light')
  localStorage.setItem('dashcam-font-size', 'small')
  render(<AppearanceProvider><Reader /></AppearanceProvider>)
  expect(screen.getByText('light/light/small/14')).toBeTruthy()
  act(() => { appearance.changePreference('dark'); appearance.changeFontSize('large') })
  expect(screen.getByText('dark/dark/large/18')).toBeTruthy()
  expect(localStorage.getItem('dashcam-appearance')).toBe('dark')
  expect(localStorage.getItem('dashcam-font-size')).toBe('large')
  expect(document.documentElement.dataset.appearance).toBe('dark')
  expect(document.documentElement.dataset.fontSize).toBe('large')
})

it('falls back from invalid saved values and ignores an invalid font choice', () => {
  localStorage.setItem('dashcam-appearance', 'invalid')
  localStorage.setItem('dashcam-font-size', 'huge')
  render(<AppearanceProvider><Reader /></AppearanceProvider>)
  expect(screen.getByText('system/dark/medium/16')).toBeTruthy()
  act(() => appearance.changeFontSize('huge'))
  expect(screen.getByText('system/dark/medium/16')).toBeTruthy()
  expect(localStorage.getItem('dashcam-font-size')).toBe('huge')
})
