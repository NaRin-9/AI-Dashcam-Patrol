// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { AuthProvider, useAuth } from './AuthContext'
import { apiGet, authApi, clearAccessToken, setAccessToken } from '@/services/api'

vi.mock('@/services/api', () => ({
  apiGet: vi.fn(), setAccessToken: vi.fn(), clearAccessToken: vi.fn(),
  authApi: { refresh: vi.fn(), login: vi.fn(), logout: vi.fn() },
}))

const wrapper = ({ children }) => <MemoryRouter><AuthProvider>{children}</AuthProvider></MemoryRouter>
afterEach(() => { cleanup(); vi.resetAllMocks() })

it('restores the session and computes role flags', async () => {
  const user = { id: 1, role: 'admin' }
  authApi.refresh.mockResolvedValue({ accessToken: 'token', user })
  apiGet.mockResolvedValue({ avatar: 'picture' })
  const { result } = renderHook(() => useAuth(), { wrapper })
  expect(result.current.loading).toBe(true)
  await waitFor(() => expect(result.current.loading).toBe(false))
  await waitFor(() => expect(result.current.avatar).toBe('picture'))
  expect(result.current.user).toEqual(user)
  expect(result.current.isAuthenticated).toBe(true)
  expect(result.current.isAdminOrAbove).toBe(true)
  expect(result.current.hasRole('admin')).toBe(true)
  expect(result.current.hasAnyRole('user', 'admin')).toBe(true)
  expect(setAccessToken).toHaveBeenCalledWith('token')
})

it('clears auth after refresh fails', async () => {
  authApi.refresh.mockRejectedValue(new Error('expired'))
  const { result } = renderHook(() => useAuth(), { wrapper })
  await waitFor(() => expect(result.current.loading).toBe(false))
  expect(result.current.user).toBeNull()
  expect(result.current.isAuthenticated).toBe(false)
  expect(clearAccessToken).toHaveBeenCalledOnce()
})

it('logs in and out even if the logout request fails', async () => {
  authApi.refresh.mockRejectedValue(new Error('expired'))
  authApi.login.mockResolvedValue({ accessToken: 'new-token', user: { id: 2, role: 'user' } })
  authApi.logout.mockRejectedValue(new Error('offline'))
  apiGet.mockResolvedValue({ avatar: null })
  const { result } = renderHook(() => useAuth(), { wrapper })
  await waitFor(() => expect(result.current.loading).toBe(false))
  await act(async () => { await result.current.login({ username: 'alice', password: 'secret' }) })
  expect(authApi.login).toHaveBeenCalledWith({ username: 'alice', password: 'secret' })
  expect(result.current.isUser).toBe(true)
  expect(setAccessToken).toHaveBeenCalledWith('new-token')
  await act(async () => { await result.current.logout() })
  expect(result.current.user).toBeNull()
  expect(result.current.avatar).toBeNull()
  expect(clearAccessToken).toHaveBeenCalled()
})

it('updates the email only for the active account', async () => {
  authApi.refresh.mockResolvedValue({ accessToken: 'token', user: { id: 1, role: 'user', email: 'old@example.com' } })
  apiGet.mockResolvedValue({ avatar: null })
  const { result } = renderHook(() => useAuth(), { wrapper })
  await waitFor(() => expect(result.current.loading).toBe(false))
  act(() => result.current.updateAccountEmail(2, 'other@example.com'))
  expect(result.current.user.email).toBe('old@example.com')
  act(() => result.current.updateAccountEmail(1, 'new@example.com'))
  expect(result.current.user.email).toBe('new@example.com')
})

