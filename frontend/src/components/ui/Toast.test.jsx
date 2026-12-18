// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import Toast from './Toast'

afterEach(() => { cleanup(); vi.useRealTimers() })

it('shows its message and closes on click', () => {
  const close = vi.fn()
  render(<Toast message="Upload done" onClose={close} />)
  expect(screen.getByRole('status').textContent).toContain('Upload done')
  fireEvent.click(screen.getByRole('button', { name: 'ปิดการแจ้งเตือน' }))
  expect(close).toHaveBeenCalledOnce()
})

it('closes after six seconds and cancels the timer on unmount', () => {
  vi.useFakeTimers()
  const close = vi.fn()
  const view = render(<Toast message="Done" onClose={close} />)
  act(() => vi.advanceTimersByTime(6000))
  expect(close).toHaveBeenCalledOnce()
  view.unmount()
  act(() => vi.advanceTimersByTime(6000))
  expect(close).toHaveBeenCalledOnce()
})
