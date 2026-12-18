// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import RiskCasesPage from './RiskCasesPage'
import { apiGet } from '@/services/api'

vi.mock('@/services/api', () => ({ apiGet: vi.fn(), apiPut: vi.fn(), apiPutForm: vi.fn() }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ isUser: false, user: { id: 1 } }) }))
vi.mock('@/routes/router', () => ({ useSearchParams: () => [new URLSearchParams(), vi.fn()] }))
vi.mock('@/hooks/useMediaQuery', () => ({ default: () => false }))
vi.mock('@/components/layout/app-shell/AppShell', () => ({ default: ({ children }) => <div>{children}</div> }))
vi.mock('@/components/ui/FilterPopover', () => ({ default: () => null }))
vi.mock('@/components/risk-cases/RiskDetails', () => ({ default: () => null }))
vi.mock('./RiskCasesDesktop', () => ({ default: ({ cases }) => <div data-testid="cases">{cases.map((item) => item.id).join(',')}</div> }))
vi.mock('./RiskCasesMobile', () => ({ default: () => null }))
afterEach(() => { cleanup(); vi.resetAllMocks() })

it('orders cases newest first', async () => {
  apiGet.mockResolvedValue({ cases: [
    { id: 'older', capturedAt: '2026-12-14T10:00:00Z' },
    { id: 'newer', capturedAt: '2026-12-15T10:00:00Z' },
  ] })
  render(<RiskCasesPage />)
  await waitFor(() => expect(screen.getByTestId('cases').textContent).toBe('newer,older'))
})

it('shows an error when cases cannot load', async () => {
  apiGet.mockRejectedValue(new Error('offline'))
  render(<RiskCasesPage />)
  await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('โหลดรายการจุดเสี่ยงไม่สำเร็จ'))
})
