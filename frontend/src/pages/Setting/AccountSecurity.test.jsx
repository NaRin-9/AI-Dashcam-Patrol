// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { ChangePassword } from './AccountSecurity'
import { apiPut } from '@/services/api'

vi.mock('@/services/api', () => ({ apiPut: vi.fn() }))
vi.mock('antd', () => ({
  Alert: ({ title }) => <div role="alert">{title}</div>,
  Button: ({ children, htmlType, loading, ...props }) => <button type={htmlType} disabled={loading} {...props}>{children}</button>,
  Input: { Password: (props) => <input type="password" {...props} /> },
}))
afterEach(() => { cleanup(); vi.resetAllMocks() })

function fill(oldPassword, newPassword, confirmPassword) {
  fireEvent.change(screen.getByLabelText('รหัสผ่านปัจจุบัน'), { target: { value: oldPassword } })
  fireEvent.change(screen.getByLabelText('รหัสผ่านใหม่'), { target: { value: newPassword } })
  fireEvent.change(screen.getByLabelText('ยืนยันรหัสผ่านใหม่'), { target: { value: confirmPassword } })
  fireEvent.click(screen.getByRole('button', { name: 'เปลี่ยนรหัสผ่าน' }))
}

it('rejects a short or mismatched new password before API use', () => {
  render(<ChangePassword />)
  fill('oldpass1', 'short', 'short')
  expect(screen.getByRole('alert').textContent).toContain('อย่างน้อย 8')
  fill('oldpass1', 'newpass12', 'different')
  expect(screen.getByRole('alert').textContent).toContain('ไม่ตรงกัน')
  expect(apiPut).not.toHaveBeenCalled()
})

it('shows the backend error message when the current password is wrong', async () => {
  const err = Object.assign(new Error('รหัสผ่านปัจจุบันไม่ถูกต้อง'), { status: 400 })
  apiPut.mockRejectedValueOnce(err)
  render(<ChangePassword />)
  fill('wrongpass', 'newpass12', 'newpass12')
  await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('รหัสผ่านปัจจุบันไม่ถูกต้อง'))
})

it('submits valid passwords and shows success', async () => {
  apiPut.mockResolvedValue({})
  render(<ChangePassword />)
  fill('oldpass1', 'newpass12', 'newpass12')
  await waitFor(() => expect(apiPut).toHaveBeenCalledWith('/users/me/password', { oldPassword: 'oldpass1', newPassword: 'newpass12' }))
  await waitFor(() => expect(screen.getByRole('status').textContent).toContain('บันทึกรหัสผ่านแล้ว'))
})
