// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import LiveMapPage from './LiveMapPage'
import useSurvey from '@/hooks/useSurvey'

vi.mock('@/hooks/useSurvey', () => ({ default: vi.fn() }))
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ isAdminOrAbove: false }) }))
vi.mock('@/routes/router', () => ({ useSearchParams: () => [new URLSearchParams()] }))
vi.mock('@/components/layout/app-shell/AppShell', () => ({ default: ({ children, query, onQueryChange }) => <div><input aria-label="Search map" value={query} onChange={(e) => onQueryChange(e.target.value)} />{children}</div> }))
vi.mock('@/components/survey-map/SurveyMap', () => ({ default: ({ data }) => <div data-testid="map-cases">{data?.cases.map((item) => item.id).join(',')}</div> }))
vi.mock('@/components/survey-map/RiskMapLegend', () => ({ default: () => null }))
afterEach(() => { cleanup(); vi.resetAllMocks() })

it('filters visible map cases by ID', () => {
  useSurvey.mockReturnValue({ data: { cases: [{ id: 'C1' }, { id: 'C2' }] }, error: false })
  render(<LiveMapPage />)
  expect(screen.getByTestId('map-cases').textContent).toBe('C1,C2')
  fireEvent.change(screen.getByLabelText('Search map'), { target: { value: 'c2' } })
  expect(screen.getByTestId('map-cases').textContent).toBe('C2')
})
