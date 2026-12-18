// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import SuperadminUsersPage from './SuperadminUsersPage'
import { apiGet, apiPost } from '@/services/api'

vi.mock('@/services/api', () => ({ apiGet: vi.fn(), apiPost: vi.fn(), apiPut: vi.fn(), apiDelete: vi.fn() }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'self' } }) }))
vi.mock('@/hooks/useMediaQuery', () => ({ default: () => false }))
vi.mock('@/components/layout/app-shell/AppShell', () => ({ default: ({ children, query, onQueryChange }) => <div><input aria-label="Search" value={query} onChange={(e) => onQueryChange(e.target.value)} />{children}</div> }))
vi.mock('@/components/admin/UserFormModal', () => ({ default: ({ open, formData, onChange, onSubmit }) => open && <form onSubmit={onSubmit}><button type="button" onClick={() => onChange({ ...formData, username: 'alice', departmentId: '4', roleId: '2' })}>Fill</button><button type="submit">Submit</button></form> }))
vi.mock('./SuperadminUsersDesktop', () => ({ default: ({ users }) => <div data-testid="users">{users.map((user) => user.username).join(',')}</div> }))
vi.mock('./SuperadminUsersMobile', () => ({ default: () => null }))
afterEach(() => { cleanup(); vi.resetAllMocks() })

it('filters users by search and role', async () => {
  apiGet.mockImplementation(async (path) => path === '/admin/users' ? { users: [{ id: '1', username: 'alice', role: 'admin' }, { id: '2', username: 'bob', role: 'user' }] } : { departments: [] })
  render(<SuperadminUsersPage />)
  await waitFor(() => expect(screen.getByTestId('users').textContent).toBe('alice,bob'))
  fireEvent.change(screen.getByLabelText('Search'), { target: { value: 'ALI' } })
  expect(screen.getByTestId('users').textContent).toBe('alice')
  fireEvent.click(screen.getByRole('button', { name: /User 1/ }))
  expect(screen.getByTestId('users').textContent).toBe('')
})

it('converts department and role IDs when adding a user', async () => {
  apiGet.mockImplementation(async (path) => path === '/admin/users' ? { users: [] } : { departments: [] })
  apiPost.mockResolvedValue({})
  render(<SuperadminUsersPage />)
  await waitFor(() => expect(screen.getByTestId('users')).toBeTruthy())
  fireEvent.click(screen.getByRole('button', { name: 'เพิ่มผู้ใช้งานใหม่' }))
  fireEvent.click(screen.getByRole('button', { name: 'Fill' }))
  fireEvent.click(screen.getByRole('button', { name: 'Submit' }))
  await waitFor(() => expect(apiPost).toHaveBeenCalledWith('/admin/users', expect.objectContaining({ username: 'alice', departmentId: 4, roleId: 2 })))
})
