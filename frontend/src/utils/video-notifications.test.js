import { describe, expect, it } from 'vitest'
import { getVideoNotificationEvents } from './video-notifications'

describe('getVideoNotificationEvents', () => {
  it('returns no events for missing or empty videos', () => {
    expect(getVideoNotificationEvents()).toEqual([])
    expect(getVideoNotificationEvents(null)).toEqual([])
    expect(getVideoNotificationEvents([])).toEqual([])
  })

  it('creates one queued event for a video still processing', () => {
    const [event] = getVideoNotificationEvents([{ id: 7, name: 'clip.mp4', status: 'processing', createdAt: '2026-12-14T10:00:00Z', sizeBytes: 100 }])
    expect(event).toEqual({ id: 'video:7:queued', videoId: 7, kind: 'queued', title: 'มีวิดีโอใหม่เข้ามา', message: 'clip.mp4', timestamp: '2026-12-14T10:00:00Z', timeMs: Date.parse('2026-12-14T10:00:00Z'), sizeBytes: 100 })
  })

  it.each([
    ['processed', 'ประมวลผลวิดีโอเสร็จแล้ว'],
    ['failed', 'ประมวลผลวิดีโอไม่สำเร็จ'],
  ])('creates a queued and %s event with the processing time', (status, title) => {
    const events = getVideoNotificationEvents([{ id: 2, name: 'road.mov', status, createdAt: '2026-12-14T10:00:00Z', processedAt: '2026-12-14T11:00:00Z', sizeBytes: 42 }])
    expect(events.map(({ id }) => id)).toEqual(['video:2:queued', `video:2:${status}`])
    expect(events[1]).toEqual({ id: `video:2:${status}`, videoId: 2, kind: status, title, message: 'road.mov', timestamp: '2026-12-14T11:00:00Z', timeMs: Date.parse('2026-12-14T11:00:00Z'), sizeBytes: 42 })
  })

  it('falls back to creation time when processing time is absent', () => {
    const events = getVideoNotificationEvents([{ id: 3, status: 'failed', createdAt: '2026-12-14T10:00:00Z' }])
    expect(events[1].timestamp).toBe(events[0].timestamp)
    expect(events[1].timeMs).toBe(events[0].timeMs)
  })

  it('uses zero for invalid timestamps and preserves video order', () => {
    const events = getVideoNotificationEvents([
      { id: 1, status: 'processed', createdAt: 'invalid', processedAt: 'invalid' },
      { id: 2, status: 'queued', createdAt: '2026-12-14T10:00:00Z' },
    ])
    expect(events.map(({ id }) => id)).toEqual(['video:1:queued', 'video:1:processed', 'video:2:queued'])
    expect(events.slice(0, 2).map(({ timeMs }) => timeMs)).toEqual([0, 0])
  })
})
