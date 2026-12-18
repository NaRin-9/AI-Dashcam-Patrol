// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import FilterPopover from './FilterPopover'

vi.mock('@/contexts/AppearanceContext', () => ({ useAppearance: () => ({ resolvedTheme: 'light' }) }))
vi.mock('antd', () => ({
  theme: { darkAlgorithm: 'dark', defaultAlgorithm: 'light' },
  ConfigProvider: ({ children }) => children,
  Popover: ({ children, content, open, onOpenChange }) => <div>{<span onClick={() => onOpenChange(!open)}>{children}</span>}{open && content}</div>,
  DatePicker: { RangePicker: ({ onChange }) => <button type="button" onClick={() => onChange(null, ['2026-12-20', '2026-12-19'])}>Invalid range</button> },
}))
afterEach(() => { cleanup(); vi.clearAllMocks() })

const emptyValue = () => ({ status: [], date: 'all', from: '', to: '' })
const groups = [{ key: 'status', label: 'Status', options: [{ value: 'open', label: 'Open' }, { value: 'closed', label: 'Closed' }] }]

it('selects multiple options and applies the draft', () => {
  const onApply = vi.fn()
  render(<FilterPopover value={emptyValue()} onApply={onApply} emptyValue={emptyValue} groups={groups} />)
  fireEvent.click(screen.getByRole('button', { name: 'ตัวกรอง' }))
  fireEvent.click(screen.getByLabelText('Open'))
  fireEvent.click(screen.getByLabelText('Closed'))
  fireEvent.click(screen.getByRole('button', { name: 'ใช้ตัวกรอง' }))
  expect(onApply).toHaveBeenCalledWith({ status: ['open', 'closed'], date: 'all', from: '', to: '' })
})

it('clears the draft and blocks an invalid date range', () => {
  const onApply = vi.fn()
  render(<FilterPopover value={{ ...emptyValue(), status: ['open'] }} onApply={onApply} emptyValue={emptyValue} groups={groups} dateFilter />)
  fireEvent.click(screen.getByRole('button', { name: 'ตัวกรอง' }))
  fireEvent.click(screen.getByRole('button', { name: 'ล้างตัวกรอง' }))
  fireEvent.click(screen.getByLabelText('กำหนดเอง'))
  fireEvent.click(screen.getByRole('button', { name: 'Invalid range' }))
  expect(screen.getByRole('alert').textContent).toContain('วันเริ่มต้น')
  expect(screen.getByRole('button', { name: 'ใช้ตัวกรอง' }).disabled).toBe(true)
  expect(onApply).not.toHaveBeenCalled()
})
