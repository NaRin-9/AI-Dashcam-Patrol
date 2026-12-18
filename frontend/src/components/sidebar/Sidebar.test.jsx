// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import Sidebar from './Sidebar'
import { useAuth } from '@/contexts/AuthContext'

vi.mock('@/contexts/AuthContext', () => ({ useAuth: vi.fn() }))
vi.mock('@/contexts/NotificationContext', () => ({ useNotificationAlerts: () => ({ unreadCount: 0 }) }))
vi.mock('@/hooks/useMediaQuery', () => ({ default: (query) => query === '(width > 760px)' }))
vi.mock('@/routes/router', () => ({ Link: ({ children, to, ...props }) => <a href={to} {...props}>{children}</a> }))
vi.mock('@/services/api', () => ({ apiGet: vi.fn() }))
vi.mock('gsap', () => ({ gsap: { matchMedia: () => ({ add: vi.fn(), revert: vi.fn() }) } }))
afterEach(() => { cleanup(); vi.resetAllMocks() })

it('shows system management navigation to superadmins', () => {
  useAuth.mockReturnValue({ user: { id: '1', username: 'root', role: 'superadmin' }, isSuperadmin: true, isAdmin: false, logout: vi.fn() })
  render(<Sidebar activePage="superadmin" />)
  expect(screen.getByRole('link', { name: /จัดการผู้ใช้/ }).getAttribute('href')).toBe('/superadmin/users')
  expect(screen.getByRole('link', { name: /จัดการแผนก/ }).getAttribute('href')).toBe('/superadmin/departments')
})
