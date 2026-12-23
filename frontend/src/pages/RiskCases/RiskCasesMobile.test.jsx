// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import RiskCasesMobile from './RiskCasesMobile'

afterEach(() => { cleanup() })

describe('RiskCasesMobile', () => {
  const sampleCases = [
    {
      id: 'RISK-101',
      riskLevel: 'touching',
      status: 'open',
      poleId: 'PEA-P01',
      confirmedLocation: [100.5018, 13.7563],
      capturedAt: '2026-12-20T08:30:00Z',
    },
    {
      id: 'RISK-102',
      riskLevel: 'near',
      status: 'resolved',
      reviewStatus: 'pending',
      confirmedLocation: [100.51234, 13.76123],
      capturedAt: '2026-12-19T14:00:00Z',
    },
  ]

  it('renders grouped mobile cards, summary count, custom filter slot and triggers onSelect', () => {
    const onSelect = vi.fn()
    render(
      <RiskCasesMobile
        cases={sampleCases}
        data={{ cases: sampleCases }}
        filter={<button type="button">ตัวกรองมือถือ</button>}
        onSelect={onSelect}
      />,
    )

    expect(screen.getByRole('status').textContent).toBe('2 จุด')
    expect(screen.getByRole('button', { name: 'ตัวกรองมือถือ' })).toBeTruthy()
    expect(screen.getByText('PEA-P01')).toBeTruthy()
    expect(screen.getByText('พิกัด 13.75630, 100.50180')).toBeTruthy()
    expect(screen.getByText('รอตรวจรับงาน')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /RISK-101/ }))
    expect(onSelect).toHaveBeenCalledWith(sampleCases[0])
  })

  it('supports custom countLabel, handles missing coordinates safely, and hides the list when cases are empty', () => {
    const { unmount } = render(
      <RiskCasesMobile
        cases={[{ id: 'RISK-NO-LOC', riskLevel: 'near', status: 'open', confirmedLocation: null, capturedAt: '2026-12-20T08:30:00Z' }]}
        data={{ cases: [] }}
        countLabel="งาน"
        onSelect={vi.fn()}
      />,
    )
    expect(screen.getByText('ยังไม่มีพิกัด')).toBeTruthy()
    expect(screen.getAllByText('1 งาน').length).toBeGreaterThanOrEqual(2)
    unmount()

    render(
      <RiskCasesMobile
        cases={[]}
        data={{ cases: [] }}
        countLabel="งาน"
        onSelect={vi.fn()}
      />,
    )
    expect(screen.getByRole('status').textContent).toBe('0 งาน')
    expect(document.querySelector('.risk-mobile-items')).toBeNull()
  })
})
