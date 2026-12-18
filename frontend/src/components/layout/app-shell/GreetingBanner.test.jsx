// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import GreetingBanner from './GreetingBanner'

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { firstName: ' Alice ', department: ' North ' } }) }))
afterEach(() => { cleanup(); vi.useRealTimers() })

it.each([
  ['2026-12-14T01:00:00Z', 'สวัสดีตอนเช้า'],
  ['2026-12-14T07:00:00Z', 'สวัสดีตอนบ่าย'],
  ['2026-12-14T11:00:00Z', 'สวัสดีตอนเย็น'],
])('uses Bangkok time for greeting at %s', (time, greeting) => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(time))
  render(<GreetingBanner />)
  expect(screen.getByText(`${greeting} คุณAlice`)).toBeTruthy()
  expect(screen.getByText('North')).toBeTruthy()
})
