// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import OverviewSummary from './OverviewSummary'

vi.mock('@/routes/router', () => ({ Link: ({ to, ...props }) => <a href={to} {...props} /> }))
afterEach(cleanup)

it.each([
  [['processed', 'failed', 'failed'], 'ล้มเหลว 2 ไฟล์'],
  [['processing', 'queued', 'failed'], 'รอ/กำลังประมวลผล 2 ไฟล์ · ล้มเหลว 1 ไฟล์'],
  [['processed'], 'ประมวลผลครบแล้ว'],
  [[], 'ยังไม่มีวิดีโอที่อัปโหลด'],
])('reports video status for %j', (statuses, note) => {
  render(<OverviewSummary cases={[]} videos={statuses.map(status => ({ status }))} />)
  expect(screen.getByText(note)).toBeTruthy()
  if (statuses.includes('failed')) expect(screen.queryByText('ประมวลผลครบแล้ว')).toBeNull()
})
