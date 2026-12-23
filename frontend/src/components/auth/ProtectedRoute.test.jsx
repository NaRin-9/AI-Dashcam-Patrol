// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import ProtectedRoute from './ProtectedRoute'

vi.mock('@/contexts/AuthContext', () => ({ useAuth: vi.fn() }))
afterEach(() => { cleanup(); vi.resetAllMocks() })

function page(roles) {
  return render(<MemoryRouter initialEntries={['/private']}><Routes>
    <Route path="/private" element={<ProtectedRoute roles={roles}><span>Private page</span></ProtectedRoute>} />
    <Route path="/login" element={<span>Login page</span>} />
  </Routes></MemoryRouter>)
}

it('shows a loading state before checking access', () => {
  useAuth.mockReturnValue({ loading: true, isAuthenticated: false })
  page(['admin'])
  expect(screen.queryByText('Private page')).toBeNull()
  expect(screen.queryByText('Login page')).toBeNull()
})

it('redirects a guest to login', () => {
  useAuth.mockReturnValue({ loading: false, isAuthenticated: false })
  page(['admin'])
  expect(screen.getByText('Login page')).toBeTruthy()
})

it('shows access denied when the role is not allowed and links to role home', () => {
  useAuth.mockReturnValue({ loading: false, isAuthenticated: true, user: { role: 'superadmin' } })
  page(['admin'])
  expect(screen.getByText('ไม่มีสิทธิ์เข้าถึงหน้านี้')).toBeTruthy()
  expect(screen.getByRole('link', { name: 'กลับสู่หน้าหลัก' }).getAttribute('href')).toBe('/superadmin')
  expect(screen.queryByText('Private page')).toBeNull()
})

it('renders the child when authorized or no roles are required', () => {
  useAuth.mockReturnValue({ loading: false, isAuthenticated: true, user: { role: 'admin' } })
  const view = page(['admin'])
  expect(screen.getByText('Private page')).toBeTruthy()
  view.unmount()
  page()
  expect(screen.getByText('Private page')).toBeTruthy()
})
