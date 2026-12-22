// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import RiskMapPanel from './RiskMapPanel'

vi.mock('@/routes/router', () => ({
  Link: ({ children, to, className }) => <a href={to} className={className}>{children}</a>,
}))
vi.mock('@/components/survey-map/SurveyMap', () => ({
  default: ({ data, selection }) => (
    <div data-testid="survey-map" data-selected={selection?.id || ''}>
      {data?.cases?.length ?? 0} cases
    </div>
  ),
}))

afterEach(() => { cleanup() })

describe('RiskMapPanel', () => {
  it('renders accessible map section heading, expand link, legend and forwards selection to SurveyMap', () => {
    render(
      <RiskMapPanel
        data={{ cases: [{ id: 'RISK-1' }, { id: 'RISK-2' }] }}
        selection={{ id: 'RISK-2' }}
      />,
    )

    expect(screen.getByRole('region', { name: 'แผนที่จุดเสี่ยง' })).toBeTruthy()
    expect(screen.getByRole('link', { name: /ขยายแผนที่/ }).getAttribute('href')).toBe('/live-map')
    const map = screen.getByTestId('survey-map')
    expect(map.textContent).toBe('2 cases')
    expect(map.getAttribute('data-selected')).toBe('RISK-2')
  })
})
