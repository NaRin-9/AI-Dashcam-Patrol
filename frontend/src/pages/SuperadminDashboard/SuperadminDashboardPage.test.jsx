// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import SuperadminDashboardPage from './SuperadminDashboardPage'
import { apiGet } from '@/services/api'

vi.mock('@/services/api', () => ({ apiGet: vi.fn(), apiPost: vi.fn() }))
vi.mock('@/routes/router', () => ({ Link: ({ children, to }) => <a href={to}>{children}</a>, Navigate: () => null, useSearchParams: () => [new URLSearchParams()] }))
vi.mock('@/components/layout/app-shell/AppShell', () => ({ default: ({ children }) => <div>{children}</div> }))
vi.mock('@/components/layout/app-shell/GreetingBanner', () => ({ default: ({ action }) => <div>{action}</div> }))
vi.mock('@/components/ui/StatCards', () => ({ default: ({ items }) => <div data-testid="stats">{items.map(({ key, count }) => `${key}:${count}`).join(',')}</div> }))
vi.mock('@/components/admin/UserFormModal', () => ({ default: () => null }))
vi.mock('@/components/admin/DepartmentFormModal', () => ({ default: () => null }))
afterEach(() => { cleanup(); vi.resetAllMocks() })

it('counts users and departments from loaded data', async () => {
  apiGet.mockImplementation(async (path) => path === '/admin/users'
    ? { users: [{ id: '1', role: 'user', isActive: true }, { id: '2', role: 'admin', isActive: false }] }
    : path === '/departments' ? { departments: [{ id: 1, name: 'North' }] } : { roles: [] })
  render(<SuperadminDashboardPage />)
  await waitFor(() => expect(screen.getByTestId('stats').textContent).toContain('total-users:2'))
  expect(screen.getByTestId('stats').textContent).toContain('active-users:1')
})

it('shows a load error', async () => {
  apiGet.mockRejectedValue(new Error('offline'))
  render(<SuperadminDashboardPage />)
  await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('offline'))
})
