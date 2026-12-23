// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import LiveMapPage from './LiveMapPage'
import useSurvey from '@/hooks/useSurvey'
import { useAuth } from '@/contexts/AuthContext'

vi.mock('@/hooks/useSurvey', () => ({ default: vi.fn() }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: vi.fn() }))
vi.mock('@/contexts/NotificationContext', () => ({ useNotificationAlerts: () => ({ unreadCount: 0 }) }))
vi.mock('@/hooks/useMediaQuery', () => ({ default: () => true }))
vi.mock('gsap', () => ({ gsap: { matchMedia: () => ({ add: vi.fn(), revert: vi.fn() }) } }))
// Leaflet requires browser layout APIs; keep AppShell/Header/Legend real and stub only the Leaflet canvas wrapper
vi.mock('@/components/survey-map/SurveyMap', () => ({
  default: ({ data, showTracks }) => (
    <div data-testid="map-cases" data-tracks={String(Boolean(showTracks))}>
      {data?.cases?.map((item) => item.id).join(',')}
    </div>
  ),
}))

afterEach(() => { cleanup(); vi.resetAllMocks() })

function renderMap(initialEntry = '/live-map') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <LiveMapPage />
    </MemoryRouter>,
  )
}

it('filters visible map cases by header search query and shows result status', () => {
  useAuth.mockReturnValue({
    user: { id: 'u1', username: 'patrol', email: 'p@test', isActive: true },
    isAdminOrAbove: false,
    isAdmin: false,
    isSuperadmin: false,
    logout: vi.fn(),
  })
  useSurvey.mockReturnValue({
    data: {
      cases: [
        { id: 'RISK-C1', poleId: 'POLE-101', riskLevel: 'touching' },
        { id: 'RISK-C2', poleId: 'POLE-202', riskLevel: 'near' },
      ],
    },
    error: false,
  })

  renderMap('/live-map')
  expect(screen.getByTestId('map-cases').textContent).toBe('RISK-C1,RISK-C2')
  expect(screen.getByTestId('map-cases').getAttribute('data-tracks')).toBe('false')

  const searchInput = screen.getByRole('searchbox', { name: 'ค้นหาจุดเสี่ยง' })
  fireEvent.change(searchInput, { target: { value: 'pole-202' } })
  expect(screen.getByTestId('map-cases').textContent).toBe('RISK-C2')
  expect(screen.getByRole('status').textContent).toContain('พบ 1 จุด')

  fireEvent.change(searchInput, { target: { value: 'missing-id' } })
  expect(screen.getByRole('status').textContent).toContain('ไม่พบจุดเสี่ยงที่ตรงกับตัวกรอง')
})

it('applies ?risk=touching URL parameter filter, allows clearing via chip, and shows error alert on survey load failure', async () => {
  useAuth.mockReturnValue({
    user: { id: 'a1', username: 'admin1', email: 'a@test', isActive: true },
    isAdminOrAbove: true,
    isAdmin: true,
    isSuperadmin: false,
    logout: vi.fn(),
  })
  useSurvey.mockReturnValue({
    data: {
      tracks: [{ points: [[100.5, 13.7], [100.6, 13.8]] }],
      cases: [
        { id: 'RISK-T1', riskLevel: 'touching' },
        { id: 'RISK-N1', riskLevel: 'near' },
      ],
    },
    error: false,
  })

  const { unmount } = renderMap('/live-map?risk=touching')
  expect(screen.getByTestId('map-cases').textContent).toBe('RISK-T1')
  expect(screen.getByTestId('map-cases').getAttribute('data-tracks')).toBe('true')
  fireEvent.click(screen.getByRole('button', { name: /^ทั้งหมด/ }))
  expect(screen.getByTestId('map-cases').textContent).toBe('RISK-T1,RISK-N1')
  unmount()

  useSurvey.mockReturnValue({ data: null, error: true })
  renderMap('/live-map')
  await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('โหลดข้อมูลแผนที่ไม่สำเร็จ'))
})
