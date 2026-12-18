import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { groupCasesByDate } from './risk-case-date-groups'

const riskCase = (id, capturedAt) => ({ id, capturedAt })

beforeEach(() => {
  // 15 Dec 2026, 00:30 in Bangkok; still 14 Dec in UTC.
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-14T17:30:00.000Z'))
})

afterEach(() => vi.useRealTimers())

describe('groupCasesByDate', () => {
  it('labels today and yesterday using Bangkok dates', () => {
    const today = riskCase('today', '2026-12-14T17:15:00.000Z')
    const yesterday = riskCase('yesterday', '2026-12-14T16:45:00.000Z')

    expect(groupCasesByDate([today, yesterday])).toEqual([
      { key: '2026-12-15', label: 'วันนี้', items: [today] },
      { key: '2026-12-14', label: 'เมื่อวาน', items: [yesterday] },
    ])
  })

  it('splits cases on either side of Bangkok midnight, even within the same UTC day', () => {
    const beforeMidnight = riskCase('before', '2026-12-14T16:59:59.000Z')
    const afterMidnight = riskCase('after', '2026-12-14T17:00:01.000Z')

    const groups = groupCasesByDate([beforeMidnight, afterMidnight])
    expect(groups.map(({ key, label }) => ({ key, label }))).toEqual([
      { key: '2026-12-14', label: 'เมื่อวาน' },
      { key: '2026-12-15', label: 'วันนี้' },
    ])
  })

  it('groups missing and invalid dates under unknown', () => {
    const missing = riskCase('missing', undefined)
    const invalid = riskCase('invalid', 'not-a-date')
    expect(groupCasesByDate([missing, invalid])).toEqual([
      { key: 'unknown', label: 'ไม่ทราบวันที่ตรวจพบ', items: [missing, invalid] },
    ])
  })

  it('preserves input order and merges only adjacent cases with the same date', () => {
    const first = riskCase('first', '2026-12-14T18:00:00.000Z')
    const second = riskCase('second', '2026-12-14T19:00:00.000Z')
    const previous = riskCase('previous', '2026-12-14T12:00:00.000Z')
    const third = riskCase('third', '2026-12-14T20:00:00.000Z')

    const groups = groupCasesByDate([first, second, previous, third])
    expect(groups).toHaveLength(3)
    expect(groups.map(({ items }) => items.map(({ id }) => id))).toEqual([
      ['first', 'second'], ['previous'], ['third'],
    ])
    expect(groups.map(({ key }) => key)).toEqual(['2026-12-15', '2026-12-14', '2026-12-15'])
  })

  it('returns no groups for no cases', () => {
    expect(groupCasesByDate([])).toEqual([])
  })

  it('labels older dates in the Bangkok calendar', () => {
    const older = riskCase('older', '2026-01-01T17:30:00.000Z')
    const [group] = groupCasesByDate([older])
    expect(group.key).toBe('2026-01-02')
    expect(group.label).toBe(new Intl.DateTimeFormat('th-TH', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Bangkok' }).format(new Date(older.capturedAt)))
    expect(group.items).toEqual([older])
  })

  it('keeps unknown groups separate when a dated case appears between them', () => {
    const first = riskCase('first', null)
    const dated = riskCase('dated', '2026-12-14T17:15:00.000Z')
    const last = riskCase('last', 'invalid')
    expect(groupCasesByDate([first, dated, last]).map(({ key, items }) => [key, items.map(({ id }) => id)])).toEqual([
      ['unknown', ['first']], ['2026-12-15', ['dated']], ['unknown', ['last']],
    ])
  })
})
