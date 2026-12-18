// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import { Table } from 'antd'
import DataTable from './DataTable'

vi.mock('antd', () => ({ Table: vi.fn(() => null) }))
afterEach(() => { cleanup(); vi.clearAllMocks() })

it('passes table defaults and an empty label', () => {
  render(<DataTable columns={[]} dataSource={[]} />)
  expect(Table.mock.calls[0][0]).toMatchObject({ rowKey: 'id', loading: false, pagination: false, scroll: { x: 'max-content' }, locale: { emptyText: 'ไม่มีข้อมูล' } })
})

it('allows supplied table options to override defaults', () => {
  render(<DataTable columns={[]} dataSource={[]} rowKey="key" loading locale={{ emptyText: 'Nothing' }} pagination={{ pageSize: 5 }} />)
  expect(Table.mock.calls[0][0]).toMatchObject({ rowKey: 'key', loading: true, locale: { emptyText: 'Nothing' }, pagination: { pageSize: 5 } })
})
