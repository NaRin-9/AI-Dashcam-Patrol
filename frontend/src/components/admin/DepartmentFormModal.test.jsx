// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import DepartmentFormModal from './DepartmentFormModal'

vi.mock('antd', () => ({ Modal: ({ open, children, title }) => open && <div>{title}{children}</div> }))
afterEach(cleanup)

it('changes name and description and submits the form', () => {
  const onChange = vi.fn()
  const onSubmit = vi.fn((event) => event.preventDefault())
  const formData = { name: 'North', description: '' }
  render(<DepartmentFormModal open formData={formData} onChange={onChange} onSubmit={onSubmit} onCancel={vi.fn()} />)
  fireEvent.change(screen.getByLabelText(/Department Name/), { target: { value: 'South' } })
  expect(onChange).toHaveBeenCalledWith({ name: 'South', description: '' })
  fireEvent.change(screen.getByLabelText(/รายละเอียด/), { target: { value: 'Area' } })
  expect(onChange).toHaveBeenCalledWith({ name: 'North', description: 'Area' })
  fireEvent.click(screen.getByRole('button', { name: 'บันทึกแผนก' }))
  expect(onSubmit).toHaveBeenCalledOnce()
})

it('shows edit title and disables actions while saving', () => {
  render(<DepartmentFormModal open mode="edit" departmentName="North" formData={{ name: 'North', description: '' }} onChange={vi.fn()} onSubmit={vi.fn()} onCancel={vi.fn()} loading error="Cannot save" />)
  expect(screen.getByText('แก้ไขแผนก: North')).toBeTruthy()
  expect(screen.getByRole('alert').textContent).toBe('Cannot save')
  expect(screen.getByRole('button', { name: 'ยกเลิก' }).disabled).toBe(true)
})
