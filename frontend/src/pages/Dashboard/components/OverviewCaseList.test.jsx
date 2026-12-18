// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import OverviewCaseList from './OverviewCaseList'

vi.mock('@/routes/router', () => ({ Link: ({ to, children }) => <a href={to}>{children}</a> }))
afterEach(cleanup)

it('shows the visible count and selects a case', () => {
  const onSelect = vi.fn()
  render(<OverviewCaseList cases={[{ id: 'C1', riskLevel: 'near', capturedAt: '2026-12-14T10:00:00Z' }]} total={3} onSelect={onSelect} />)
  expect(screen.getByRole('status').textContent).toContain('1 จาก 3')
  fireEvent.click(screen.getByRole('button', { name: /C1/ }))
  expect(onSelect).toHaveBeenCalledWith('C1')
})

it('distinguishes loading, empty search, and load error', () => {
  const view = render(<OverviewCaseList cases={[]} total={null} onSelect={vi.fn()} />)
  expect(screen.getByText('กำลังโหลดจุดเสี่ยง…')).toBeTruthy()
  view.rerender(<OverviewCaseList cases={[]} total={3} isSearching onSelect={vi.fn()} />)
  expect(screen.getByText('ไม่พบจุดเสี่ยงที่ตรงกับรหัสนี้')).toBeTruthy()
  view.rerender(<OverviewCaseList cases={[]} total={null} error onSelect={vi.fn()} />)
  expect(screen.getByText('ข้อมูลไม่พร้อมใช้งาน')).toBeTruthy()
})
