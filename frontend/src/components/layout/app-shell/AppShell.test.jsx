// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import AppShell from './AppShell'
import { useAuth } from '@/contexts/AuthContext'
import { useNotificationAlerts } from '@/contexts/NotificationContext'
import useMediaQuery from '@/hooks/useMediaQuery'

vi.mock('@/contexts/AuthContext', () => ({ useAuth: vi.fn() }))
vi.mock('@/contexts/NotificationContext', () => ({ useNotificationAlerts: vi.fn() }))
vi.mock('@/hooks/useMediaQuery', () => ({ default: vi.fn() }))
vi.mock('@/services/api', () => ({ apiGet: vi.fn().mockResolvedValue({ items: [] }) }))
vi.mock('@/routes/router', () => ({
  Link: ({ children, to, ...props }) => <a href={to} {...props}>{children}</a>,
}))
vi.mock('gsap', () => ({ gsap: { matchMedia: () => ({ add: vi.fn(), revert: vi.fn() }) } }))

afterEach(() => { cleanup(); vi.resetAllMocks() })

describe('AppShell (Sidebar + AppHeader integration)', () => {
  it('renders mobile bottom navigation, unread notification badge, More menu drawer and header search', () => {
    const logout = vi.fn()
    const onQueryChange = vi.fn()
    useAuth.mockReturnValue({
      user: { id: 'u-1', username: 'patrol01', firstName: 'Somchai', lastName: 'PEA', email: 's@pea.test', role: 'user', isActive: true },
      isSuperadmin: false,
      isAdmin: false,
      isAdminOrAbove: false,
      logout,
    })
    useNotificationAlerts.mockReturnValue({ unreadCount: 5 })
    // Simulate mobile viewport (< 760px): hasSideRail = false
    useMediaQuery.mockReturnValue(false)

    render(
      <AppShell activePage="cases" title="รายการจุดเสี่ยง" query="" onQueryChange={onQueryChange}>
        <div>เนื้อหาหลัก</div>
      </AppShell>,
    )

    expect(screen.getByRole('heading', { name: 'รายการจุดเสี่ยง' })).toBeTruthy()
    expect(screen.getByText('เนื้อหาหลัก')).toBeTruthy()
    expect(screen.getByLabelText('5 การแจ้งเตือนใหม่').textContent).toBe('5')

    // Header search input forwards query updates
    fireEvent.change(screen.getByRole('searchbox', { name: 'ค้นหาจุดเสี่ยง' }), { target: { value: 'RISK-9' } })
    expect(onQueryChange).toHaveBeenCalledWith('RISK-9')

    // Mobile "เพิ่มเติม" drawer opens and shows secondary links + logout
    fireEvent.click(screen.getByRole('button', { name: /เพิ่มเติม/ }))
    const dialog = screen.getByRole('dialog', { name: 'เมนูเพิ่มเติม' })
    expect(dialog).toBeTruthy()
    expect(screen.getByRole('link', { name: /วิดีโอของฉัน/ }).getAttribute('href')).toBe('/my-videos')
  })
})
