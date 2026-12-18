// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { apiGet } from '@/services/api'
import NotificationsPage from './NotificationsPage'

vi.mock('@/components/layout/app-shell/AppShell', () => ({ default: ({ children, query, onQueryChange }) => <div><input aria-label="Search notifications" value={query} onChange={(event) => onQueryChange(event.target.value)} />{children}</div> }))
vi.mock('@/components/ui/FilterPopover', () => ({ default: () => null }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'tester' } }) }))
vi.mock('@/hooks/useMediaQuery', () => ({ default: () => false }))
vi.mock('@/routes/router', () => ({ Link: ({ to, ...props }) => <a href={to} {...props} /> }))
vi.mock('@/services/api', () => ({ apiGet: vi.fn() }))

afterEach(() => { cleanup(); localStorage.clear(); vi.resetAllMocks() })

it('keeps the latest event when the initial load finishes last', async () => {
  const initial = Promise.withResolvers()
  apiGet.mockReturnValueOnce(initial.promise).mockResolvedValueOnce({ items: [{
    id: 'video:1:processed', kind: 'processed', path: '/reviews', title: 'สำเร็จแล้ว',
    message: 'test.mp4', timestamp: '2026-12-18T09:00:00Z',
  }] })
  render(<NotificationsPage />)
  await act(async () => { window.dispatchEvent(new CustomEvent('notification-updated')) })
  const link = await screen.findByRole('link', { name: 'เปิดรายการรอตรวจสอบ · test.mp4' })
  await act(async () => { initial.resolve({ items: [] }) })
  expect(link.isConnected).toBe(true)
})

it('labels notifications by their actual destination and separates cases from videos', async () => {
  const cases = [
    ['pending', '/case-reviews?case=A', 'งานรอตรวจรับ', 'risk'],
    ['approved', '/risk-cases?case=B', 'รายการจุดเสี่ยง', 'risk'],
    ['rework', '/risk-cases?case=C', 'รายการจุดเสี่ยง', 'risk'],
    ['processed', '/reviews', 'รายการรอตรวจสอบ', 'video'],
    ['queued', '/my-videos?video=D', 'รายการวิดีโอ', 'video'],
  ]
  apiGet.mockResolvedValue({ items: cases.map(([kind, path]) => ({
    id: kind, kind, path, title: kind, message: kind, timestamp: '2026-12-17T09:00:00Z',
  })) })
  render(<NotificationsPage />)
  for (const [kind, path, destination, category] of cases) {
    const link = await screen.findByRole('link', { name: `เปิด${destination} · ${kind}` })
    expect(link.getAttribute('href')).toBe(path)
    expect(link.closest('li').dataset.category).toBe(category)
  }
})

it('sorts newest first, filters by search, and persists read state', async () => {
  apiGet.mockResolvedValue({ items: [
    { id: 'old', kind: 'queued', path: '/my-videos', title: 'Old event', message: 'old.mp4', timestamp: '2026-12-14T09:00:00Z' },
    { id: 'new', kind: 'failed', path: '/my-videos', title: 'New event', message: 'new.mp4', timestamp: '2026-12-15T09:00:00Z' },
  ] })
  render(<NotificationsPage />)
  const links = await screen.findAllByRole('link')
  expect(links.map((link) => link.getAttribute('aria-label'))).toEqual(['เปิดรายการวิดีโอ · new.mp4', 'เปิดรายการวิดีโอ · old.mp4'])
  fireEvent.change(screen.getByLabelText('Search notifications'), { target: { value: 'NEW' } })
  expect(screen.getAllByRole('link')).toHaveLength(1)
  fireEvent.click(screen.getByRole('button', { name: 'ทำเครื่องหมายว่าอ่าน' }))
  expect(JSON.parse(localStorage.getItem('pea-patrol:read-notifications:tester'))).toContain('new')
})
