// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import AppHeader from './AppHeader'
import { useAuth } from '@/contexts/AuthContext'

vi.mock('@/contexts/AuthContext', () => ({ useAuth: vi.fn() }))
vi.mock('@/routes/router', () => ({ Link: ({ children, to, onClick }) => <a href={to} onClick={onClick}>{children}</a> }))
afterEach(() => { cleanup(); vi.resetAllMocks() })

it('shows account identity and calls logout', () => {
  const logout = vi.fn()
  useAuth.mockReturnValue({ user: { id: 1, username: 'alice', firstName: 'Alice', lastName: 'North', email: 'a@example.com', isActive: true }, logout })
  render(<AppHeader activePage="overview" title="Home" />)
  expect(screen.getByText('Alice North', { selector: '.dash-account-name' })).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'ออกจากระบบ' }))
  expect(logout).toHaveBeenCalledOnce()
})
