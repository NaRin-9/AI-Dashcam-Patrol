// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import StatCards from './StatCards'

vi.mock('@/routes/router', () => ({
  Link: ({ children, to, className }) => <a href={to} className={className}>{children}</a>,
}))

afterEach(() => { cleanup() })

describe('StatCards', () => {
  it('formats numbers in Thai locale, renders link cards and handles null counts cleanly', () => {
    render(
      <StatCards
        label="สรุปสถิติ"
        items={[
          { key: 'total', label: 'จุดเสี่ยงสะสม', count: 1250, unit: 'จุด', to: '/risk-cases', note: 'อัปเดตล่าสุด' },
          { key: 'pending', label: 'กำลังโหลด', count: null, unit: 'จุด' },
        ]}
      />,
    )

    expect(screen.getByLabelText('สรุปสถิติ')).toBeTruthy()
    const link = screen.getByRole('link', { name: 'จุดเสี่ยงสะสม' })
    expect(link.getAttribute('href')).toBe('/risk-cases')
    expect(screen.getByText((1250).toLocaleString('th-TH'))).toBeTruthy()
    expect(screen.getByText('จุด')).toBeTruthy()
    expect(screen.getByText('อัปเดตล่าสุด')).toBeTruthy()
    expect(screen.getByText('—')).toBeTruthy()
  })
})
