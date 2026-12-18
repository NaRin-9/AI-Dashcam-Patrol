// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import ProfilePage from './ProfilePage'
import { apiGet, apiPut } from '@/services/api'
import { useAuth } from '@/contexts/AuthContext'

vi.mock('@/services/api', () => ({ apiGet: vi.fn(), apiPut: vi.fn() }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: vi.fn() }))
vi.mock('@/components/layout/app-shell/AppShell', () => ({ default: ({ children }) => <div>{children}</div> }))
vi.mock('./ProfileAvatar', () => ({ default: () => null }))
vi.mock('@/components/ui/Button', () => ({ default: ({ children, htmlType, onClick, disabled }) => <button type={htmlType || 'button'} onClick={onClick} disabled={disabled}>{children}</button> }))
vi.mock('antd', () => ({ Alert: ({ title }) => <div role="alert">{title}</div>, Button: () => null, Input: (props) => <input {...props} /> }))
afterEach(() => { cleanup(); vi.resetAllMocks() })

const user = { id: 1, username: 'alice', firstName: 'Alice', email: 'old@example.com', officePhone: '123', mobilePhone: '' }

it('sends only changed trimmed contact fields and updates auth email', async () => {
  const updateAccountEmail = vi.fn()
  useAuth.mockReturnValue({ updateAccountEmail })
  apiGet.mockResolvedValue({ user, avatar: null })
  apiPut.mockResolvedValue({ user: { ...user, email: 'new@example.com' } })
  render(<ProfilePage />)
  await waitFor(() => expect(screen.getByRole('button', { name: 'แก้ไขข้อมูลติดต่อ' })).toBeTruthy())
  fireEvent.click(screen.getByRole('button', { name: 'แก้ไขข้อมูลติดต่อ' }))
  fireEvent.change(screen.getByLabelText('อีเมล'), { target: { value: '  new@example.com  ' } })
  fireEvent.click(screen.getByRole('button', { name: 'บันทึก' }))
  await waitFor(() => expect(apiPut).toHaveBeenCalledWith('/users/me', { email: 'new@example.com' }))
  await waitFor(() => expect(updateAccountEmail).toHaveBeenCalledWith(1, 'new@example.com'))
})

it('closes the editor without an API request when nothing changed', async () => {
  useAuth.mockReturnValue({ updateAccountEmail: vi.fn() })
  apiGet.mockResolvedValue({ user, avatar: null })
  render(<ProfilePage />)
  await waitFor(() => expect(screen.getByRole('button', { name: 'แก้ไขข้อมูลติดต่อ' })).toBeTruthy())
  fireEvent.click(screen.getByRole('button', { name: 'แก้ไขข้อมูลติดต่อ' }))
  fireEvent.click(screen.getByRole('button', { name: 'บันทึก' }))
  await waitFor(() => expect(screen.getByRole('button', { name: 'แก้ไขข้อมูลติดต่อ' })).toBeTruthy())
  expect(apiPut).not.toHaveBeenCalled()
})
