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

it('renders role-aware pending review KPI cards for admins', () => {
  render(<OverviewSummary isAdmin cases={[{ riskLevel: 'touching' }]} videos={[]} pendingAiReviews={4} pendingCaseReviews={2} riskCasesLink="/live-map" />)
  expect(screen.getByText('ตรวจสอบผล AI')).toBeTruthy()
  expect(screen.getByText('เฟรมจาก AI รอการยืนยัน')).toBeTruthy()
  expect(screen.getByText('ตรวจรับงานแก้ไข')).toBeTruthy()
  expect(screen.getByText('งานซ่อมที่ส่งรอตรวจรับ')).toBeTruthy()
})
