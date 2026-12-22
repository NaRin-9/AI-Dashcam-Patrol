// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import SuperadminUsersMobile from './SuperadminUsersMobile'

afterEach(() => { cleanup() })

describe('SuperadminUsersMobile', () => {
  const departments = [
    { id: 10, name: 'ฝ่ายปฏิบัติการ' },
    { id: 20, name: 'ฝ่ายบำรุงรักษา' },
  ]

  const users = [
    {
      id: 'u-1',
      username: 'field_bob',
      firstName: 'Bob',
      lastName: 'Builder',
      email: 'bob@example.test',
      role: 'user',
      departmentId: 10,
      isActive: true,
    },
    {
      id: 'u-self',
      username: 'root_admin',
      firstName: '',
      lastName: '',
      email: 'root@example.test',
      role: 'superadmin',
      departmentId: null,
      isActive: false,
    },
  ]

  it('shows an empty message when no users match', () => {
    render(
      <SuperadminUsersMobile
        users={[]}
        departments={departments}
        currentUserId="u-self"
        onDepartmentChange={vi.fn()}
        onRoleChange={vi.fn()}
        onEdit={vi.fn()}
        onDelete={vi.fn()}
      />,
    )
    expect(screen.getByRole('status').textContent).toContain('ไม่พบผู้ใช้งานที่ตรงกับเงื่อนไข')
  })

  it('expands a user card and invokes department, role, edit and delete callbacks', () => {
    const onDepartmentChange = vi.fn()
    const onRoleChange = vi.fn()
    const onEdit = vi.fn()
    const onDelete = vi.fn()

    render(
      <SuperadminUsersMobile
        users={users}
        departments={departments}
        currentUserId="u-self"
        onDepartmentChange={onDepartmentChange}
        onRoleChange={onRoleChange}
        onEdit={onEdit}
        onDelete={onDelete}
      />,
    )

    expect(screen.getByText('(คุณ)')).toBeTruthy()
    expect(screen.getByText('Bob Builder')).toBeTruthy()

    // Expand Bob's accordion item
    fireEvent.click(screen.getByText('field_bob'))

    expect(screen.getByText('bob@example.test')).toBeTruthy()

    fireEvent.change(screen.getByLabelText('แผนกของ field_bob'), { target: { value: '20' } })
    expect(onDepartmentChange).toHaveBeenCalledWith('u-1', '20')

    fireEvent.change(screen.getByLabelText('บทบาทของ field_bob'), { target: { value: '2' } })
    expect(onRoleChange).toHaveBeenCalledWith('u-1', '2')

    fireEvent.click(screen.getByRole('button', { name: /แก้ไข/ }))
    expect(onEdit).toHaveBeenCalledWith(users[0])

    fireEvent.click(screen.getByRole('button', { name: /ลบ/ }))
    expect(onDelete).toHaveBeenCalledWith(users[0])
  })
})
