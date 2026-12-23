// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import LoginPage from './LoginPage'
import { useAuth } from '@/contexts/AuthContext'
import { useNavigate } from '@/routes/router'

vi.mock('@/contexts/AuthContext', () => ({ useAuth: vi.fn() }))
vi.mock('@/routes/router', () => ({ Link: ({ children }) => <span>{children}</span>, useNavigate: vi.fn() }))
vi.mock('@/routes', () => ({ homePathForRole: (role) => role === 'superadmin' ? '/superadmin' : '/dashboard' }))
afterEach(() => { cleanup(); localStorage.clear(); vi.resetAllMocks() })

it('validates empty credentials before login', () => {
  const login = vi.fn()
  useAuth.mockReturnValue({ login, isAuthenticated: false })
  useNavigate.mockReturnValue(vi.fn())
  render(<LoginPage />)
  fireEvent.click(screen.getByRole('button', { name: 'เข้าสู่ระบบ' }))
  expect(screen.getByText('กรุณากรอกชื่อผู้ใช้งาน')).toBeTruthy()
  expect(screen.getByText('กรุณากรอกรหัสผ่าน')).toBeTruthy()
  expect(login).not.toHaveBeenCalled()
})

it('trims the username and navigates after login', async () => {
  const login = vi.fn().mockResolvedValue({ user: { role: 'admin' } })
  const navigate = vi.fn()
  useAuth.mockReturnValue({ login, isAuthenticated: false })
  useNavigate.mockReturnValue(navigate)
  render(<LoginPage />)
  fireEvent.change(screen.getByLabelText('ชื่อผู้ใช้งาน'), { target: { value: '  alice  ' } })
  fireEvent.change(screen.getByLabelText('รหัสผ่าน'), { target: { value: 'secret' } })
  fireEvent.click(screen.getByRole('button', { name: 'เข้าสู่ระบบ' }))
  await waitFor(() => expect(login).toHaveBeenCalledWith({ username: 'alice', password: 'secret', rememberMe: false }))
  await waitFor(() => expect(navigate).toHaveBeenCalledWith('/dashboard', { replace: true }))
})
