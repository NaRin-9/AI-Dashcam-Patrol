// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import ProfileAvatar from './ProfileAvatar'
import { apiPutWithProgress } from '@/services/api'

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ setAvatar: vi.fn() }) }))
vi.mock('@/services/api', () => ({ apiPutWithProgress: vi.fn() }))
vi.mock('antd', () => ({ Button: ({ children, onClick }) => <button onClick={onClick}>{children}</button>, message: { success: vi.fn() } }))
afterEach(() => { cleanup(); vi.resetAllMocks() })

it('rejects an unsupported avatar file before uploading', () => {
  const { container } = render(<ProfileAvatar displayName="Alice" initialAvatar={null} />)
  fireEvent.change(container.querySelector('input[type="file"]'), { target: { files: [new File(['text'], 'avatar.txt', { type: 'text/plain' })] } })
  expect(screen.getByRole('alert').textContent).toContain('JPG, PNG หรือ WebP')
  expect(apiPutWithProgress).not.toHaveBeenCalled()
})
