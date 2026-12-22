// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import SuperadminDepartmentsMobile from './SuperadminDepartmentsMobile'

afterEach(() => { cleanup() })

describe('SuperadminDepartmentsMobile', () => {
  const departments = [
    { id: 5, name: 'แผนกสำรวจสายส่ง', description: 'ดูแลเขตภาคกลาง', userCount: 4 },
    { id: 6, name: 'แผนกฉุกเฉิน', description: '', userCount: 0 },
  ]

  it('shows empty state when there are no departments', () => {
    render(<SuperadminDepartmentsMobile departments={[]} onEdit={vi.fn()} onDelete={vi.fn()} />)
    expect(screen.getByRole('status').textContent).toContain('ยังไม่มีข้อมูลแผนกในระบบ')
  })

  it('expands department accordion details and triggers edit and delete actions', () => {
    const onEdit = vi.fn()
    const onDelete = vi.fn()

    render(
      <SuperadminDepartmentsMobile
        departments={departments}
        onEdit={onEdit}
        onDelete={onDelete}
      />,
    )

    expect(screen.getByText('แผนกสำรวจสายส่ง')).toBeTruthy()
    expect(screen.getByText('4 คน')).toBeTruthy()

    fireEvent.click(screen.getByText('แผนกสำรวจสายส่ง'))

    expect(screen.getByText('#5')).toBeTruthy()
    expect(screen.getByText('ดูแลเขตภาคกลาง')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /แก้ไข/ }))
    expect(onEdit).toHaveBeenCalledWith(departments[0])

    fireEvent.click(screen.getByRole('button', { name: /ลบ/ }))
    expect(onDelete).toHaveBeenCalledWith(departments[0])
  })
})
