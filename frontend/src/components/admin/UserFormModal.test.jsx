// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import UserFormModal from './UserFormModal'

vi.mock('antd', () => ({ Modal: ({ open, children, title }) => open && <div>{title}{children}</div> }))
afterEach(cleanup)
const formData = { firstName: '', lastName: '', departmentId: '', username: '', email: '', password: '', roleId: 1, isActive: true }

it('shows add fields and sends changed role and department values', () => {
  const onChange = vi.fn()
  render(<UserFormModal open formData={formData} departments={[{ id: 4, name: 'North' }]} onChange={onChange} onSubmit={vi.fn()} onCancel={vi.fn()} />)
  expect(screen.getByLabelText(/^รหัสผ่าน/).type).toBe('password')
  fireEvent.change(screen.getByLabelText(/แผนก/), { target: { value: '4' } })
  expect(onChange).toHaveBeenCalledWith({ ...formData, departmentId: '4' })
  fireEvent.change(screen.getByLabelText(/บทบาท/), { target: { value: '2' } })
  expect(onChange).toHaveBeenCalledWith({ ...formData, roleId: 2 })
  fireEvent.click(screen.getByRole('button', { name: 'แสดงรหัสผ่าน' }))
  expect(screen.getByLabelText(/^รหัสผ่าน/).type).toBe('text')
})

it('shows edit-only active field, error, and disabled actions while loading', () => {
  render(<UserFormModal open mode="edit" username="alice" formData={formData} onChange={vi.fn()} onSubmit={vi.fn()} onCancel={vi.fn()} loading error="Cannot save" />)
  expect(screen.queryByLabelText(/^รหัสผ่าน/)).toBeNull()
  expect(screen.getByLabelText(/เปิดใช้งานบัญชีนี้/).checked).toBe(true)
  expect(screen.getByRole('alert').textContent).toBe('Cannot save')
  expect(screen.getByRole('button', { name: 'ยกเลิก' }).disabled).toBe(true)
})
