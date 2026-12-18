// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import VideoPlayer from './VideoPlayer'
import { getVideoPlaybackUrl } from '@/services/api'

vi.mock('@/services/api', () => ({ getVideoPlaybackUrl: vi.fn() }))
vi.mock('antd', () => ({ Modal: ({ children }) => <div>{children}</div>, Spin: () => null }))
afterEach(() => { cleanup(); vi.resetAllMocks() })

it('loads a playback URL for the selected video', async () => {
  getVideoPlaybackUrl.mockResolvedValue('blob:video')
  render(<VideoPlayer video={{ id: 'v1', name: 'road.mp4' }} onClose={vi.fn()} />)
  await waitFor(() => expect(screen.getByLabelText('road.mp4').getAttribute('src')).toBe('blob:video'))
  expect(getVideoPlaybackUrl).toHaveBeenCalledWith('v1', expect.any(AbortSignal))
})

it('shows an error when playback fails', async () => {
  getVideoPlaybackUrl.mockRejectedValue(new Error('missing'))
  render(<VideoPlayer video={{ id: 'v1', name: 'road.mp4' }} onClose={vi.fn()} />)
  await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('เปิดวิดีโอไม่สำเร็จ'))
})

it('aborts playback retrieval on unmount', () => {
  getVideoPlaybackUrl.mockReturnValue(new Promise(() => {}))
  const view = render(<VideoPlayer video={{ id: 'v1', name: 'road.mp4' }} onClose={vi.fn()} />)
  const signal = getVideoPlaybackUrl.mock.calls[0][1]
  view.unmount()
  expect(signal.aborted).toBe(true)
})
