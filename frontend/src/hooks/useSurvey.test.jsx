// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { apiGet } from '@/services/api'
import useSurvey from './useSurvey'

vi.mock('@/services/api', () => ({ apiGet: vi.fn() }))
afterEach(() => { cleanup(); vi.resetAllMocks() })

it('loads survey data and passes an abort signal', async () => {
  const data = { cases: [{ id: 1 }] }
  apiGet.mockResolvedValue(data)
  const { result } = renderHook(() => useSurvey())
  await waitFor(() => expect(result.current).toEqual({ data, error: false }))
  expect(apiGet).toHaveBeenCalledWith('/live-map', { signal: expect.any(AbortSignal) })
})

it('reports a request failure', async () => {
  apiGet.mockRejectedValue(new Error('offline'))
  const { result } = renderHook(() => useSurvey())
  await waitFor(() => expect(result.current).toEqual({ data: null, error: true }))
})

it('aborts the request and ignores a late response after unmount', async () => {
  let resolve
  apiGet.mockReturnValue(new Promise((done) => { resolve = done }))
  const { unmount } = renderHook(() => useSurvey())
  const signal = apiGet.mock.calls[0][1].signal
  unmount()
  expect(signal.aborted).toBe(true)
  await act(async () => { resolve({ cases: [] }) })
})
