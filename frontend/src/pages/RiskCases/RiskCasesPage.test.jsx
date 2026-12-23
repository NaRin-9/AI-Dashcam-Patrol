// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import RiskCasesPage from './RiskCasesPage'
import { apiGet, apiPut } from '@/services/api'
import { useAuth } from '@/contexts/AuthContext'
import useMediaQuery from '@/hooks/useMediaQuery'

vi.mock('@/services/api', () => ({ apiGet: vi.fn(), apiPut: vi.fn(), apiPutForm: vi.fn(), apiStream: vi.fn() }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: vi.fn() }))
vi.mock('@/contexts/AppearanceContext', () => ({ useAppearance: () => ({ resolvedTheme: 'light' }) }))
vi.mock('@/contexts/NotificationContext', () => ({ useNotificationAlerts: () => ({ unreadCount: 0 }) }))
vi.mock('@/hooks/useMediaQuery', () => ({ default: vi.fn() }))
vi.mock('gsap', () => ({ gsap: { matchMedia: () => ({ add: vi.fn(), revert: vi.fn() }) } }))

afterEach(() => { cleanup(); vi.resetAllMocks() })

function mockDefaultAuth(isUser = false) {
  useAuth.mockReturnValue({
    user: { id: 'u1', username: 'field_worker', email: 'f@test', role: isUser ? 'user' : 'admin', isActive: true },
    isUser,
    isAdmin: !isUser,
    isSuperadmin: false,
    isAdminOrAbove: !isUser,
    logout: vi.fn(),
  })
}

function renderRiskCases(initialEntry = '/risk-cases') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <RiskCasesPage />
    </MemoryRouter>,
  )
}

it('orders cases newest first on real mobile view and allows field user to advance open case to in_progress', async () => {
  mockDefaultAuth(true)
  // Simulate mobile/compact viewport so real RiskCasesMobile + RiskDetails modal are exercised together
  useMediaQuery.mockImplementation((q) => q.includes('max-width'))
  apiGet.mockResolvedValue({
    cases: [
      { id: 'RISK-OLD', riskLevel: 'near', status: 'open', confirmedLocation: [100.501, 13.751], capturedAt: '2026-12-14T10:00:00Z' },
      { id: 'RISK-NEW', riskLevel: 'touching', status: 'open', confirmedLocation: [100.502, 13.752], capturedAt: '2026-12-15T10:00:00Z' },
    ],
  })
  apiPut.mockResolvedValue({ status: 'in_progress' })

  renderRiskCases('/risk-cases')

  await waitFor(() => expect(screen.getByText('RISK-NEW')).toBeTruthy())
  const cards = Array.from(document.querySelectorAll('.risk-mobile-card strong')).map((el) => el.textContent)
  expect(cards).toEqual(['RISK-NEW', 'RISK-OLD'])

  // Open RiskDetails modal and click "เริ่มดำเนินการ"
  fireEvent.click(screen.getByRole('button', { name: /RISK-NEW/ }))
  const startBtn = await screen.findByRole('button', { name: 'เริ่มดำเนินการ' })
  fireEvent.click(startBtn)

  await waitFor(() => {
    expect(apiPut).toHaveBeenCalledWith('/risk-cases/RISK-NEW/status', { status: 'in_progress', note: '' })
  })
  await waitFor(() => expect(screen.getByRole('button', { name: 'ส่งตรวจรับงาน' })).toBeTruthy())
}, 15000)

it('shows missing linked case notice for ?case=UNKNOWN and error alert when API fails', async () => {
  mockDefaultAuth(false)
  useMediaQuery.mockImplementation((q) => q.includes('max-width'))
  apiGet.mockImplementation(async (path) => path === '/risk-cases' ? { cases: [] } : { items: [] })

  const { unmount } = renderRiskCases('/risk-cases?case=RISK-999')
  await waitFor(() => expect(screen.getByText('ไม่พบจุดเสี่ยงจากการแจ้งเตือนนี้')).toBeTruthy())
  expect(screen.getByText('ยังไม่มีจุดเสี่ยงที่ยืนยันแล้ว')).toBeTruthy()
  unmount()

  apiGet.mockImplementation(async (path) => {
    if (path === '/risk-cases') throw new Error('offline')
    return { items: [] }
  })
  renderRiskCases('/risk-cases')
  await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('โหลดรายการจุดเสี่ยงไม่สำเร็จ'))
})
