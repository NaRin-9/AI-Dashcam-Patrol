// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import CaseReviewsPage from './CaseReviewsPage'
import { apiGet, apiPut } from '@/services/api'
import { useAuth } from '@/contexts/AuthContext'
import useMediaQuery from '@/hooks/useMediaQuery'

vi.mock('@/services/api', () => ({ apiGet: vi.fn(), apiPut: vi.fn(), apiStream: vi.fn() }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: vi.fn() }))
vi.mock('@/contexts/AppearanceContext', () => ({ useAppearance: () => ({ resolvedTheme: 'light' }) }))
vi.mock('@/contexts/NotificationContext', () => ({ useNotificationAlerts: () => ({ unreadCount: 0 }) }))
vi.mock('@/hooks/useMediaQuery', () => ({ default: vi.fn() }))
vi.mock('gsap', () => ({ gsap: { matchMedia: () => ({ add: vi.fn(), revert: vi.fn() }) } }))

afterEach(() => { cleanup(); vi.resetAllMocks() })

function setupAdminMobile() {
  useAuth.mockReturnValue({
    user: { id: 'a1', username: 'reviewer_admin', email: 'a@test', role: 'admin', isActive: true },
    isAdmin: true,
    isSuperadmin: false,
    isAdminOrAbove: true,
    logout: vi.fn(),
  })
  useMediaQuery.mockImplementation((q) => q.includes('max-width'))
}

it('keeps only submitted cases, orders newest first, requires rework reason and submits approval through RiskDetails', async () => {
  setupAdminMobile()
  let currentCases = [
    { id: 'RISK-OLD', riskLevel: 'near', status: 'resolved', reviewStatus: 'pending', confirmedLocation: [100.5, 13.7], capturedAt: '2026-12-14T10:00:00Z' },
    { id: 'RISK-UNSUBMITTED', riskLevel: 'touching', status: 'open', confirmedLocation: [100.5, 13.7], capturedAt: '2026-12-16T10:00:00Z' },
    { id: 'RISK-NEW', riskLevel: 'touching', status: 'resolved', reviewStatus: 'pending', confirmedLocation: [100.51, 13.76], capturedAt: '2026-12-15T10:00:00Z' },
  ]
  apiGet.mockImplementation(async (path) => path === '/risk-cases' ? { cases: currentCases } : { items: [] })
  apiPut.mockImplementation(async () => {
    currentCases = currentCases.map((c) => c.id === 'RISK-NEW' ? { ...c, reviewStatus: 'approved' } : c)
    return { reviewStatus: 'approved' }
  })

  render(
    <MemoryRouter initialEntries={['/case-reviews']}>
      <CaseReviewsPage />
    </MemoryRouter>,
  )

  await waitFor(() => expect(screen.getByText('RISK-NEW')).toBeTruthy())
  const renderedIds = Array.from(document.querySelectorAll('.risk-mobile-card strong')).map((el) => el.textContent)
  expect(renderedIds).toEqual(['RISK-NEW', 'RISK-OLD'])

  // Open RISK-NEW details modal
  fireEvent.click(screen.getByRole('button', { name: /RISK-NEW/ }))
  const reworkBtn = await screen.findByRole('button', { name: 'ส่งกลับแก้ไข' })

  // Rework without note must display validation alert
  fireEvent.click(reworkBtn)
  expect(screen.getByRole('alert').textContent).toContain('กรุณาระบุเหตุผลที่ส่งกลับแก้ไข')
  expect(apiPut).not.toHaveBeenCalled()

  // Approve submission reloads cases and updates review status
  fireEvent.click(screen.getByRole('button', { name: 'ตรวจรับงาน' }))
  await waitFor(() => {
    expect(apiPut).toHaveBeenCalledWith('/risk-cases/RISK-NEW/review', { decision: 'approved', note: '' })
  })
  await waitFor(() => expect(screen.getAllByText('เสร็จสิ้น (ตรวจรับแล้ว)').length).toBeGreaterThan(0))

  // Status tabs filter between pending and approved cases
  fireEvent.click(screen.getByRole('tab', { name: /ตรวจรับแล้ว/ }))
  expect(Array.from(document.querySelectorAll('.risk-mobile-card strong')).map((el) => el.textContent)).toEqual(['RISK-NEW'])
  fireEvent.click(screen.getByRole('tab', { name: /รอตรวจรับ/ }))
  expect(Array.from(document.querySelectorAll('.risk-mobile-card strong')).map((el) => el.textContent)).toEqual(['RISK-OLD'])
}, 15000)

it('shows a load error when API request fails', async () => {
  setupAdminMobile()
  apiGet.mockImplementation(async (path) => {
    if (path === '/risk-cases') throw new Error('offline')
    return { items: [] }
  })
  render(
    <MemoryRouter initialEntries={['/case-reviews']}>
      <CaseReviewsPage />
    </MemoryRouter>,
  )
  await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('โหลดรายการงานไม่สำเร็จ'))
})
