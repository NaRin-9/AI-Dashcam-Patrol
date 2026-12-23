// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import DashboardPage from './DashboardPage'
import useSurvey from '@/hooks/useSurvey'

vi.mock('@/hooks/useSurvey', () => ({ default: vi.fn() }))
vi.mock('@/services/api', () => ({ apiGet: vi.fn().mockResolvedValue({ videos: [] }) }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ isAdmin: false }) }))
vi.mock('@/components/layout/app-shell/AppShell', () => ({ default: ({ children, query, onQueryChange }) => <div><input aria-label="Search cases" value={query} onChange={(event) => onQueryChange(event.target.value)} />{children}</div> }))
vi.mock('@/components/layout/app-shell/GreetingBanner', () => ({ default: () => null }))
vi.mock('./components/RiskMapPanel', () => ({ default: () => null }))
vi.mock('./components/OverviewSummary', () => ({ default: () => null }))
vi.mock('./components/OverviewCaseList', () => ({ default: ({ cases }) => <div data-testid="cases">{cases.map((item) => item.id).join(',')}</div> }))
afterEach(() => { cleanup(); vi.resetAllMocks() })

it('sorts cases newest first and searches by ID or poleId', () => {
  useSurvey.mockReturnValue({ data: { cases: [
    { id: 'C1', poleId: 'POLE-NORTH', capturedAt: '2026-12-14T10:00:00Z' },
    { id: 'C2', poleId: 'POLE-SOUTH', capturedAt: '2026-12-15T10:00:00Z' },
  ] }, error: false })
  render(<DashboardPage />)
  expect(screen.getByTestId('cases').textContent).toBe('C2,C1')
  fireEvent.change(screen.getByLabelText('Search cases'), { target: { value: 'c1' } })
  expect(screen.getByTestId('cases').textContent).toBe('C1')
  fireEvent.change(screen.getByLabelText('Search cases'), { target: { value: 'pole-south' } })
  expect(screen.getByTestId('cases').textContent).toBe('C2')
})
