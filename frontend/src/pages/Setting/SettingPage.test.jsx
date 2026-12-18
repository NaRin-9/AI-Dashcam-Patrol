// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import SettingPage from './SettingPage'
import { useAppearance } from '@/contexts/AppearanceContext'

vi.mock('@/contexts/AppearanceContext', () => ({ useAppearance: vi.fn() }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ isSuperadmin: false }) }))
vi.mock('@/routes/router', () => ({ Link: ({ children, to }) => <a href={to}>{children}</a> }))
vi.mock('@/components/layout/app-shell/AppShell', () => ({ default: ({ children }) => <div>{children}</div> }))
vi.mock('./AccountSecurity', () => ({ default: () => null, ChangePassword: () => null }))
vi.mock('./NotificationSettings', () => ({ default: () => null }))
afterEach(() => { cleanup(); vi.resetAllMocks() })

it('sends theme and font choices to the appearance context', () => {
  const changePreference = vi.fn()
  const changeFontSize = vi.fn()
  useAppearance.mockReturnValue({ preference: 'system', resolvedTheme: 'dark', fontSize: 'medium', changePreference, changeFontSize })
  render(<SettingPage section="appearance" />)
  fireEvent.click(screen.getByLabelText('สว่าง'))
  expect(changePreference).toHaveBeenCalledWith('light')
  fireEvent.change(screen.getByRole('slider', { name: 'ขนาดตัวอักษร' }), { target: { value: '2' } })
  expect(changeFontSize).toHaveBeenCalledWith('large')
})
