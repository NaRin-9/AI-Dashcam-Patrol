// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import RiskDetails from './RiskDetails'

vi.mock('@/contexts/AppearanceContext', () => ({ useAppearance: () => ({ resolvedTheme: 'light' }) }))
vi.mock('antd', () => ({ theme: { darkAlgorithm: 'dark', defaultAlgorithm: 'light' }, ConfigProvider: ({ children }) => children, Modal: ({ children }) => <div>{children}</div> }))
afterEach(cleanup)
const riskCase = { id: 'case-1', capturedAt: '2026-12-14T10:00:00Z', confirmedLocation: [100.5, 13.7], riskLevel: 'near', status: 'open' }

it('advances an open case without a photo', async () => {
  const onStatusChange = vi.fn().mockResolvedValue(undefined)
  render(<RiskDetails riskCase={riskCase} onStatusChange={onStatusChange} />)
  fireEvent.click(screen.getByRole('button', { name: 'เริ่มดำเนินการ' }))
  await waitFor(() => expect(onStatusChange).toHaveBeenCalledWith('in_progress', '', null))
})

it('requires a photo before marking a case resolved', () => {
  const onStatusChange = vi.fn()
  render(<RiskDetails riskCase={{ ...riskCase, status: 'in_progress' }} onStatusChange={onStatusChange} />)
  fireEvent.click(screen.getByRole('button', { name: 'ดำเนินการแล้ว' }))
  expect(screen.getByRole('alert').textContent).toContain('กรุณาถ่ายหรือเลือกภาพ')
  expect(onStatusChange).not.toHaveBeenCalled()
})

it('requires a reason for rework and trims it before submitting', async () => {
  const onReview = vi.fn().mockResolvedValue(undefined)
  render(<RiskDetails riskCase={{ ...riskCase, reviewStatus: 'pending' }} onReview={onReview} />)
  fireEvent.click(screen.getByRole('button', { name: 'ส่งกลับแก้ไข' }))
  expect(screen.getByRole('alert').textContent).toContain('กรุณาระบุเหตุผล')
  fireEvent.change(screen.getByLabelText('เหตุผลเมื่อส่งกลับแก้ไข'), { target: { value: '  redo  ' } })
  fireEvent.click(screen.getByRole('button', { name: 'ส่งกลับแก้ไข' }))
  await waitFor(() => expect(onReview).toHaveBeenCalledWith('rework', 'redo'))
})
