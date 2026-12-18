// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import CaseReviewsPage from './CaseReviewsPage'
import { apiGet } from '@/services/api'

vi.mock('@/services/api', () => ({ apiGet: vi.fn(), apiPut: vi.fn() }))
vi.mock('@/routes/router', () => ({ useSearchParams: () => [new URLSearchParams(), vi.fn()] }))
vi.mock('@/hooks/useMediaQuery', () => ({ default: () => false }))
vi.mock('@/components/layout/app-shell/AppShell', () => ({ default: ({ children }) => <div>{children}</div> }))
vi.mock('@/components/ui/FilterPopover', () => ({ default: () => null }))
vi.mock('@/components/risk-cases/RiskDetails', () => ({ default: () => null }))
vi.mock('@/pages/RiskCases/RiskCasesDesktop', () => ({ default: ({ cases }) => <div data-testid="cases">{cases.map((item) => item.id).join(',')}</div> }))
vi.mock('@/pages/RiskCases/RiskCasesMobile', () => ({ default: () => null }))
afterEach(() => { cleanup(); vi.resetAllMocks() })

it('keeps only submitted cases and orders them newest first', async () => {
  apiGet.mockResolvedValue({ cases: [
    { id: 'old', reviewStatus: 'pending', capturedAt: '2026-12-14T10:00:00Z' },
    { id: 'unsubmitted', capturedAt: '2026-12-16T10:00:00Z' },
    { id: 'new', reviewStatus: 'approved', capturedAt: '2026-12-15T10:00:00Z' },
  ] })
  render(<CaseReviewsPage />)
  await waitFor(() => expect(screen.getByTestId('cases').textContent).toBe('new,old'))
})

it('shows a load error', async () => {
  apiGet.mockRejectedValue(new Error('offline'))
  render(<CaseReviewsPage />)
  await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('โหลดรายการงานไม่สำเร็จ'))
})
