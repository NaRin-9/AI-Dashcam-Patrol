// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { apiGet, consumeStream } from '@/services/api'
import { NotificationProvider, useNotificationAlerts } from './NotificationContext'

vi.mock('./AuthContext', () => ({ useAuth: () => ({ user: { id: 'tester' }, isAuthenticated: true }) }))
vi.mock('@/services/api', () => ({ apiGet: vi.fn(), consumeStream: vi.fn() }))
afterEach(() => { cleanup(); vi.useRealTimers(); vi.resetAllMocks() })

function Bell() {
  return <span>Unread {useNotificationAlerts().unreadCount}</span>
}

it('ignores a stale focus response after the AI status changed', async () => {
  const stale = Promise.withResolvers()
  let emit
  consumeStream.mockImplementation((path, signal, handler, onOpen) => {
    onOpen?.()
    emit = handler
    return new Promise(resolve => signal.addEventListener('abort', () => resolve()))
  })
  apiGet.mockResolvedValueOnce({ videoUploads: true }).mockResolvedValueOnce({ items: [] })
    .mockReturnValueOnce(stale.promise)
    .mockResolvedValueOnce({ items: [{ id: 'video:1:processed', title: 'Done', message: 'test.mp4' }] })
  await act(async () => { render(<NotificationProvider><Bell /></NotificationProvider>) })
  window.dispatchEvent(new Event('focus'))
  await act(async () => { emit({ type: 'notification', id: 'video:1:processed', data: '{}' }) })
  expect(screen.getByText('Unread 1')).toBeTruthy()
  await act(async () => { stale.resolve({ items: [] }) })
  expect(screen.queryByText('Unread 1')).toBeTruthy()
})

it('resyncs missed results after subscribing again, even when no new event arrives', async () => {
  vi.useFakeTimers()
  const disconnected = Promise.withResolvers()
  const item = { id: 'video:1:failed', title: 'Failed', message: 'test.mp4' }
  let items = []
  let connections = 0
  apiGet.mockImplementation(async path => path === '/notifications' ? { items } : { videoUploads: true })
  consumeStream.mockImplementation((path, signal, handler, onOpen) => {
    connections++
    if (connections === 2) items = [item]
    onOpen?.()
    return connections === 1 ? disconnected.promise : new Promise(resolve => signal.addEventListener('abort', () => resolve()))
  })
  const sync = vi.fn()
  window.addEventListener('notification-updated', sync)
  try {
    await act(async () => { render(<NotificationProvider><Bell /></NotificationProvider>) })
    sync.mockClear()
    await act(async () => { disconnected.resolve() })
    await act(async () => { await vi.advanceTimersByTimeAsync(3000) })
    expect(screen.getByText('Unread 1')).toBeTruthy()
    expect(screen.getByText('Failed · test.mp4')).toBeTruthy()
    expect(sync).toHaveBeenCalledTimes(1)
  } finally {
    window.removeEventListener('notification-updated', sync)
  }
})
