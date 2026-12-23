// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { apiGet, consumeStream } from '@/services/api'
import AIStatusPage from './AIStatusPage'

vi.mock('@/components/layout/app-shell/AppShell', () => ({ default: ({ children }) => children }))
vi.mock('@/services/api', () => ({ apiGet: vi.fn(), consumeStream: vi.fn() }))
afterEach(cleanup)
afterEach(() => vi.unstubAllGlobals())

it('loads history on page and result changes only, and recovers when the last page disappears', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
  let emit
  consumeStream.mockImplementation((path, signal, callback) => {
    emit = data => act(() => callback({ type: 'status', data: JSON.stringify(data) }))
    return new Promise(resolve => signal.addEventListener('abort', () => resolve()))
  })
  const result = (total, name) => ({
    pageSize: 20, total,
    videos: name ? [{ id: name, name, status: 'processed', processedAt: '2026-12-18T01:00:00Z' }] : [],
  })
  apiGet.mockResolvedValueOnce(result(21, 'first.mp4'))
    .mockResolvedValueOnce(result(21, 'last.mp4'))
    .mockResolvedValueOnce(result(20))
    .mockResolvedValueOnce(result(20, 'updated.mp4'))
  render(<AIStatusPage />)
  emit({ historyTotal: 21 })
  await screen.findByText('21 ไฟล์')
  emit({ historyTotal: 21, progress: { percent: 55 } })
  expect(apiGet).toHaveBeenCalledTimes(1)
  fireEvent.click(screen.getByText('2'))
  await screen.findByText('last.mp4')
  emit({ historyTotal: 20 })
  await screen.findByText('updated.mp4')
  expect(apiGet.mock.calls.map(([path]) => path)).toEqual([1, 2, 2, 1].map(page => `/ai/history?page=${page}`))
})

it('shows a retry state and still loads processing history when the stream disconnects', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn() }))
  apiGet.mockResolvedValueOnce({ pageSize: 20, total: 1, videos: [{ id: 'v1', name: 'offline-history.mp4', status: 'processed', processedAt: '2026-12-18T01:00:00Z' }] })
  consumeStream.mockRejectedValue(new Error('offline'))
  render(<AIStatusPage />)
  expect(await screen.findByRole('alert')).toHaveProperty('textContent', 'กำลังเชื่อมต่อสถานะ AI อีกครั้ง…')
  expect(await screen.findByText('offline-history.mp4')).toBeTruthy()
})
