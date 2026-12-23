// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import MyVideosPage from './MyVideosPage'
import { apiGet, apiPut, apiDelete } from '@/services/api'
import { showConfirm } from '@/components/ui/ConfirmDialog'

vi.mock('@/services/api', () => ({ apiGet: vi.fn(), apiPut: vi.fn(), apiDelete: vi.fn() }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: { id: 'me' }, isAdmin: false }) }))
vi.mock('@/routes/router', () => ({ useSearchParams: () => [new URLSearchParams(), vi.fn()] }))
vi.mock('@/components/ui/ConfirmDialog', () => ({ showConfirm: vi.fn() }))
vi.mock('@/components/layout/app-shell/AppShell', () => ({ default: ({ children, query, onQueryChange }) => <div><input aria-label="Search videos" value={query} onChange={(e) => onQueryChange(e.target.value)} />{children}</div> }))
vi.mock('./components/VideoUpload', () => ({ default: () => null }))
vi.mock('./components/VideoPlayer', () => ({ default: () => null }))
vi.mock('antd', () => ({
  Dropdown: ({ children, menu }) => <div>{children}<button onClick={() => menu.onClick({ key: 'rename' })}>Rename</button><button onClick={() => menu.onClick({ key: 'remove' })}>Remove</button></div>,
  Input: ({ value, onChange }) => <input aria-label="ชื่อวิดีโอ" value={value} onChange={onChange} />,
  message: { error: vi.fn() },
  Modal: ({ open, children, onOk }) => open && <div>{children}<button onClick={onOk}>Save rename</button></div>,
}))
afterEach(() => { cleanup(); vi.resetAllMocks() })

it('filters videos by name and shows the matching status', async () => {
  apiGet.mockResolvedValue({ videos: [
    { id: '1', name: 'north.mp4', createdAt: '2026-12-14T10:00:00Z', sizeBytes: 1000, status: 'processed', uploadedBy: 'me' },
    { id: '2', name: 'south.mp4', createdAt: '2026-12-14T10:00:00Z', sizeBytes: 1000, status: 'failed', uploadedBy: 'me' },
  ] })
  render(<MyVideosPage />)
  await waitFor(() => expect(screen.getByText('north.mp4')).toBeTruthy())
  fireEvent.change(screen.getByLabelText('Search videos'), { target: { value: 'SOUTH' } })
  expect(screen.queryByText('north.mp4')).toBeNull()
  expect(screen.getByText('south.mp4')).toBeTruthy()
  expect(screen.getByText('ประมวลผลไม่สำเร็จ')).toBeTruthy()
})

it('shows a load error and retries when clicking retry', async () => {
  apiGet.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ videos: [] })
  render(<MyVideosPage />)
  await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('โหลดรายการวิดีโอไม่สำเร็จ'))
  fireEvent.click(screen.getByRole('button', { name: 'ลองอีกครั้ง' }))
  await waitFor(() => expect(screen.getByText('ยังไม่มีวิดีโอที่อัปโหลด')).toBeTruthy())
})

it('trims a renamed video before sending it', async () => {
  apiGet.mockResolvedValue({ videos: [{ id: '1', name: 'old.mp4', createdAt: '2026-12-14T10:00:00Z', sizeBytes: 1000, status: 'processed', uploadedBy: 'me' }] })
  apiPut.mockResolvedValue({ video: { name: 'new.mp4' } })
  render(<MyVideosPage />)
  await waitFor(() => expect(screen.getByText('old.mp4')).toBeTruthy())
  fireEvent.click(screen.getByRole('button', { name: 'Rename' }))
  fireEvent.change(screen.getByLabelText('ชื่อวิดีโอ'), { target: { value: '  new.mp4  ' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save rename' }))
  await waitFor(() => expect(apiPut).toHaveBeenCalledWith('/videos/1', { name: 'new.mp4' }))
})

it('deletes only after confirmation', async () => {
  apiGet.mockResolvedValue({ videos: [{ id: '1', name: 'old.mp4', createdAt: '2026-12-14T10:00:00Z', sizeBytes: 1000, status: 'processed', uploadedBy: 'me' }] })
  apiDelete.mockResolvedValue({})
  render(<MyVideosPage />)
  await waitFor(() => expect(screen.getByText('old.mp4')).toBeTruthy())
  fireEvent.click(screen.getByRole('button', { name: 'Remove' }))
  expect(apiDelete).not.toHaveBeenCalled()
  await showConfirm.mock.calls[0][0].onConfirm()
  expect(apiDelete).toHaveBeenCalledWith('/videos/1')
})
