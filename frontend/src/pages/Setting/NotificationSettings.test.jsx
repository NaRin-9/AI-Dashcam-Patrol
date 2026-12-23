// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import NotificationSettings from './NotificationSettings'
import { useNotificationAlerts } from '@/contexts/NotificationContext'

vi.mock('@/contexts/NotificationContext', () => ({ useNotificationAlerts: vi.fn() }))
vi.mock('antd', () => ({
  Alert: ({ title, action }) => <div role="alert">{title}{action}</div>,
  Button: ({ children, onClick }) => <button onClick={onClick}>{children}</button>,
  Switch: ({ checked, onChange, disabled }) => <input type="checkbox" aria-label="อัปโหลดวิดีโอ" checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} />,
}))
afterEach(() => { cleanup(); vi.resetAllMocks() })

it('retries when preferences fail to load', () => {
  const retryPreferences = vi.fn()
  useNotificationAlerts.mockReturnValue({ notificationPreferences: { error: true }, retryPreferences })
  render(<NotificationSettings />)
  fireEvent.click(screen.getByRole('button', { name: 'ลองอีกครั้ง' }))
  expect(retryPreferences).toHaveBeenCalledOnce()
})

it('saves a changed preference', async () => {
  const updateVideoUploadPreference = vi.fn().mockResolvedValue(undefined)
  useNotificationAlerts.mockReturnValue({ notificationPreferences: { enabled: true }, updateVideoUploadPreference })
  render(<NotificationSettings />)
  fireEvent.click(screen.getByRole('checkbox', { name: 'อัปโหลดวิดีโอ' }))
  await waitFor(() => expect(updateVideoUploadPreference).toHaveBeenCalledWith(false))
})

it('shows a save error while retaining the prior preference', async () => {
  useNotificationAlerts.mockReturnValue({ notificationPreferences: { enabled: true }, updateVideoUploadPreference: vi.fn().mockRejectedValue(new Error('offline')) })
  render(<NotificationSettings />)
  fireEvent.click(screen.getByRole('checkbox', { name: 'อัปโหลดวิดีโอ' }))
  await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('บันทึกการตั้งค่าการแจ้งเตือนไม่สำเร็จ กรุณาลองอีกครั้ง'))
  expect(screen.getByRole('checkbox').checked).toBe(true)
})
