import { describe, expect, it } from 'vitest'
import { getCaseStatusLabel, getRiskStatusLabel } from './risk-case-format'

describe('getRiskStatusLabel', () => {
  it.each([
    ['open', 'รอดำเนินการ'],
    ['in_progress', 'กำลังดำเนินการ'],
    ['resolved', 'ดำเนินการแล้ว'],
  ])('formats normal status %s', (status, label) => {
    expect(getRiskStatusLabel(status)).toBe(label)
  })

  it('keeps an unknown status readable and handles missing values', () => {
    expect(getRiskStatusLabel('on_hold')).toBe('on_hold')
    expect(getRiskStatusLabel(null)).toBe('ยังไม่มีข้อมูล')
    expect(getRiskStatusLabel(undefined)).toBe('ยังไม่มีข้อมูล')
  })

  it('preserves an empty or numeric status according to the fallback rule', () => {
    expect(getRiskStatusLabel('')).toBe('')
    expect(getRiskStatusLabel(0)).toBe(0)
  })
})

describe('getCaseStatusLabel', () => {
  it.each([
    ['approved', 'เสร็จสิ้น (ตรวจรับแล้ว)'],
    ['rework', 'ส่งกลับแก้ไข'],
    ['pending', 'รอตรวจรับงาน'],
  ])('prioritizes review status %s over work status', (reviewStatus, label) => {
    expect(getCaseStatusLabel({ reviewStatus, status: 'open', statusLabel: 'legacy' })).toBe(label)
  })

  it('uses normal work status when there is no recognized review status', () => {
    expect(getCaseStatusLabel({ status: 'in_progress' })).toBe('กำลังดำเนินการ')
    expect(getCaseStatusLabel({ reviewStatus: 'unknown', status: 'resolved' })).toBe('ดำเนินการแล้ว')
  })

  it('falls back to statusLabel, then an empty-state label', () => {
    expect(getCaseStatusLabel({ statusLabel: 'รอข้อมูลเพิ่มเติม' })).toBe('รอข้อมูลเพิ่มเติม')
    expect(getCaseStatusLabel({ status: null, statusLabel: 'open' })).toBe('รอดำเนินการ')
    expect(getCaseStatusLabel({})).toBe('ยังไม่มีข้อมูล')
  })

  it('prefers a present status over the legacy statusLabel', () => {
    expect(getCaseStatusLabel({ status: 'open', statusLabel: 'resolved' })).toBe('รอดำเนินการ')
    expect(getCaseStatusLabel({ reviewStatus: 'unknown', statusLabel: 'legacy' })).toBe('legacy')
  })
})
