// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { clearAccessToken } from '@/services/api'
import ResetPasswordPage from './ResetPasswordPage'

const response = (status, body = {}) => ({
  status,
  ok: status >= 200 && status < 300,
  json: async () => body,
})

beforeEach(() => {
  clearAccessToken()
  vi.stubGlobal('fetch', vi.fn())
})

afterEach(() => {
  cleanup()
  clearAccessToken()
  vi.unstubAllGlobals()
})

function renderPage() {
  render(<MemoryRouter><ResetPasswordPage /></MemoryRouter>)
}

function requestCode(email = 'alice@example.com') {
  fireEvent.change(screen.getByLabelText('อีเมล'), { target: { value: email } })
  fireEvent.click(screen.getByText('ส่งรหัสยืนยัน', { selector: 'button' }))
}

it('completes the reset flow with the verified token and password', async () => {
  fetch.mockResolvedValueOnce(response(200, { message: 'verification code sent' }))
    .mockResolvedValueOnce(response(200, { resetToken: 'verified-token' }))
    .mockResolvedValueOnce(response(200, { message: 'password reset successfully' }))
  renderPage()

  requestCode()
  expect(await screen.findByText(/หากอีเมลนี้มีบัญชีที่ใช้งานอยู่/)).toBeTruthy()
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ email: 'alice@example.com' })

  fireEvent.paste(screen.getByLabelText('หลักที่ 1'), {
    clipboardData: { getData: () => '12 3456' },
  })
  fireEvent.click(screen.getByText('ยืนยันรหัส', { selector: 'button' }))
  expect(await screen.findByLabelText('รหัสผ่านใหม่')).toBeTruthy()
  expect(JSON.parse(fetch.mock.calls[1][1].body)).toEqual({ email: 'alice@example.com', otp: '123456' })

  fireEvent.change(screen.getByLabelText('รหัสผ่านใหม่'), { target: { value: 'NewSecure123!' } })
  fireEvent.change(screen.getByLabelText('ยืนยันรหัสผ่านใหม่'), { target: { value: 'NewSecure123!' } })
  fireEvent.click(screen.getByText('ตั้งรหัสผ่านใหม่', { selector: 'button' }))
  expect(await screen.findByText(/เปลี่ยนรหัสผ่านเรียบร้อยแล้ว/)).toBeTruthy()
  expect(JSON.parse(fetch.mock.calls[2][1].body)).toEqual({ resetToken: 'verified-token', password: 'NewSecure123!' })
})

it('rejects invalid input before making requests', async () => {
  renderPage()
  requestCode('not-an-email')
  expect(screen.getByText('กรุณากรอกอีเมลให้ถูกต้อง')).toBeTruthy()
  expect(fetch).not.toHaveBeenCalled()

  fetch.mockResolvedValueOnce(response(200))
  requestCode()
  await screen.findByText('ยืนยันรหัส', { selector: 'button' })
  fireEvent.click(screen.getByText('ยืนยันรหัส', { selector: 'button' }))
  expect(screen.getByText('กรุณากรอกรหัสยืนยัน 6 หลัก')).toBeTruthy()
  expect(fetch).toHaveBeenCalledTimes(1)
})

it('keeps the OTP step when verification fails and shows the server error', async () => {
  fetch.mockResolvedValueOnce(response(200)).mockResolvedValueOnce(response(400, { error: 'invalid otp' }))
  renderPage()
  requestCode()
  await screen.findByText('ยืนยันรหัส', { selector: 'button' })
  fireEvent.paste(screen.getByLabelText('หลักที่ 1'), {
    clipboardData: { getData: () => '123456' },
  })
  fireEvent.click(screen.getByText('ยืนยันรหัส', { selector: 'button' }))
  await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/รหัสยืนยันไม่ถูกต้องหรือหมดอายุแล้ว/))
  expect(screen.getByText('ยืนยันรหัส', { selector: 'button' })).toBeTruthy()
  expect(fetch).toHaveBeenCalledTimes(2)
})

it('moves focus backward when backspace is pressed in an empty OTP box', async () => {
  fetch.mockResolvedValueOnce(response(200))
  renderPage()
  requestCode()
  await screen.findByLabelText('หลักที่ 2')
  const first = screen.getByLabelText('หลักที่ 1')
  const second = screen.getByLabelText('หลักที่ 2')
  second.focus()
  fireEvent.keyDown(second, { key: 'Backspace' })
  expect(document.activeElement).toBe(first)
})
