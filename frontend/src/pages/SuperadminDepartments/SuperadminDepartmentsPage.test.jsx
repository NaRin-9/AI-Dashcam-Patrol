// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import SuperadminDepartmentsPage from './SuperadminDepartmentsPage'
import { apiGet, apiPost } from '@/services/api'

vi.mock('@/services/api', () => ({ apiGet: vi.fn(), apiPost: vi.fn(), apiPut: vi.fn(), apiDelete: vi.fn() }))
vi.mock('@/hooks/useMediaQuery', () => ({ default: () => false }))
vi.mock('@/components/layout/app-shell/AppShell', () => ({ default: ({ children }) => <div>{children}</div> }))
vi.mock('@/components/admin/DepartmentFormModal', () => ({ default: ({ open, formData, onChange, onSubmit }) => open && <form onSubmit={onSubmit}><button type="button" onClick={() => onChange({ ...formData, name: 'North' })}>Fill</button><button type="submit">Submit</button></form> }))
vi.mock('./SuperadminDepartmentsDesktop', () => ({ default: ({ departments }) => <div data-testid="departments">{departments.map((department) => department.name).join(',')}</div> }))
vi.mock('./SuperadminDepartmentsMobile', () => ({ default: () => null }))
afterEach(() => { cleanup(); vi.resetAllMocks() })

it('loads departments and submits a new one', async () => {
  apiGet.mockResolvedValue({ departments: [{ id: 1, name: 'South' }] })
  apiPost.mockResolvedValue({})
  render(<SuperadminDepartmentsPage />)
  await waitFor(() => expect(screen.getByTestId('departments').textContent).toBe('South'))
  fireEvent.click(screen.getByRole('button', { name: 'เพิ่มแผนกใหม่' }))
  fireEvent.click(screen.getByRole('button', { name: 'Fill' }))
  fireEvent.click(screen.getByRole('button', { name: 'Submit' }))
  await waitFor(() => expect(apiPost).toHaveBeenCalledWith('/departments', { name: 'North', description: '' }))
})

it('shows an error when departments fail to load', async () => {
  apiGet.mockRejectedValue(new Error('offline'))
  render(<SuperadminDepartmentsPage />)
  await waitFor(() => expect(screen.getByText('offline')).toBeTruthy())
})
