import UiButton from '@/components/ui/Button'
import { useCallback, useEffect, useMemo, useState } from 'react'
import AppShell from '@/components/layout/app-shell/AppShell'
import Icon from '@/components/ui/UserIcon'
import FilterPopover from '@/components/ui/FilterPopover'
import { useAuth } from '@/contexts/AuthContext'
import useMediaQuery from '@/hooks/useMediaQuery'
import { Link } from '@/routes/router'
import { apiGet } from '@/services/api'
import { captureTime } from '@/utils/risk-case-format'
import './notifications.css'

const videoStatusText = {
  queued: { label: 'วิดีโอใหม่', detail: 'อัปโหลดวิดีโอใหม่แล้ว', priority: 'อัปโหลดแล้ว' },
  processed: { label: 'ประมวลผลเสร็จ', detail: 'วิเคราะห์วิดีโอเสร็จสิ้นแล้ว', priority: 'เสร็จแล้ว' },
  failed: { label: 'ประมวลผลไม่สำเร็จ', detail: 'ระบบประมวลผลวิดีโอไม่สำเร็จ กรุณาตรวจสอบไฟล์', priority: 'ต้องตรวจสอบ' },
  processing: { label: 'เริ่มประมวลผล' },
  confirmed: { label: 'ยืนยันจุดเสี่ยง' },
  pending: { label: 'งานรอตรวจรับ', roles: ['admin'] },
  approved: { label: 'ตรวจรับงานแล้ว', roles: ['user'] },
  rework: { label: 'ส่งกลับแก้ไข', roles: ['user'] },
}

const notificationDayKey = new Intl.DateTimeFormat('en-CA', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  timeZone: 'Asia/Bangkok',
})

const notificationDayLabel = new Intl.DateTimeFormat('th-TH', {
  dateStyle: 'long',
  timeZone: 'Asia/Bangkok',
})

const emptyFilters = () => ({ read: [], severity: [], date: 'all', from: '', to: '' })

function getNotificationDayKey(timestamp) {
  return timestamp ? notificationDayKey.format(new Date(timestamp)) : 'unknown'
}

function getNotificationDayLabel(dayKey) {
  if (dayKey === 'unknown') return 'ไม่ระบุวันเวลา'

  const todayKey = getNotificationDayKey(new Date().toISOString())
  if (dayKey === todayKey) return 'วันนี้'

  const yesterday = new Date()
  yesterday.setDate(yesterday.getDate() - 1)
  if (dayKey === getNotificationDayKey(yesterday.toISOString())) return 'เมื่อวาน'

  const [year, month, day] = dayKey.split('-').map(Number)
  return notificationDayLabel.format(new Date(Date.UTC(year, month - 1, day, 12)))
}

function readStorageKey(userId) {
  return `pea-patrol:read-notifications:${userId || 'guest'}`
}

function loadReadIds(storageKey) {
  try {
    const raw = localStorage.getItem(storageKey)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? new Set(parsed) : new Set()
  } catch {
    return new Set()
  }
}

export default function NotificationsPage() {
  const { user, isAdmin } = useAuth()
  const storageKey = readStorageKey(user?.id)
  const isMobile = useMediaQuery('(max-width: 760px)')
  const filterGroups = useMemo(() => {
    const currentRole = isAdmin ? 'admin' : 'user'
    const severityOptions = Object.entries(videoStatusText)
      .filter(([, item]) => !item.roles || item.roles.includes(currentRole))
      .map(([value, item]) => ({ value, label: item.label }))
    return [
      { key: 'read', label: 'สถานะการอ่าน', options: [{ value: 'unread', label: 'ยังไม่อ่าน' }, { value: 'read', label: 'อ่านแล้ว' }] },
      { key: 'severity', label: 'เหตุการณ์', options: severityOptions },
    ]
  }, [isAdmin])

  const [query, setQuery] = useState('')
  const [filters, setFilters] = useState(emptyFilters)
  const [videoState, setVideoState] = useState({ items: [], loaded: false, error: false })
  const [readIds, setReadIds] = useState(() => loadReadIds(storageKey))

  useEffect(() => {
    setReadIds(loadReadIds(storageKey))
  }, [storageKey])

  useEffect(() => {
    let request
    function loadVideos() {
      request?.abort()
      request = new AbortController()
      const { signal } = request
      apiGet('/notifications', { signal })
        .then(({ items }) => {
          if (!signal.aborted) setVideoState({ items: items ?? [], loaded: true, error: false })
        })
        .catch(() => {
          if (!signal.aborted) setVideoState((current) => ({ ...current, loaded: true, error: true }))
        })
    }
    loadVideos()
    window.addEventListener('notification-updated', loadVideos)
    window.addEventListener('focus', loadVideos)
    return () => { request.abort(); window.removeEventListener('notification-updated', loadVideos); window.removeEventListener('focus', loadVideos) }
  }, [storageKey])

  const persistReadIds = useCallback((nextSet) => {
    setReadIds(nextSet)
    try {
      localStorage.setItem(storageKey, JSON.stringify([...nextSet]))
      window.dispatchEvent(new Event('notifications-read'))
    } catch {
      // Ignore storage quota or private browsing restrictions.
    }
  }, [storageKey])

  const notifications = useMemo(() => {
    return videoState.items.map((event) => {
      const isCase = ['confirmed', 'pending', 'approved', 'rework'].includes(event.kind)
      return {
        id: event.id,
        category: isCase ? 'risk' : 'video',
        severity: event.kind,
        icon: isCase ? 'list' : 'video',
        destination: event.path.startsWith('/case-reviews') ? 'ตรวจรับงานแก้ไข'
          : event.path === '/reviews' ? 'ตรวจสอบผล AI'
          : isCase ? 'รายการจุดเสี่ยง' : 'รายการวิดีโอ',
        title: event.title,
        subtitle: event.message,
        timestamp: event.timestamp,
        timeMs: Date.parse(event.timestamp) || 0,
        path: event.path,
      }
    }).sort((a, b) => b.timeMs - a.timeMs)
  }, [videoState.items])

  const loading = !videoState.loaded
  const allFailed = videoState.error && notifications.length === 0

  const counts = useMemo(() => {
    let unread = 0
    for (const item of notifications) {
      if (!readIds.has(item.id)) unread += 1
    }
    return { unread }
  }, [notifications, readIds])

  const term = query.trim().toLowerCase()
  const visible = useMemo(() => {
    const today = getNotificationDayKey(new Date().toISOString())
    const weekStart = getNotificationDayKey(new Date(Date.now() - 6 * 86400000).toISOString())
    return notifications.filter((item) => {
      if (filters.read.length && !filters.read.includes(readIds.has(item.id) ? 'read' : 'unread')) return false
      if (filters.severity.length && !filters.severity.includes(item.severity)) return false
      const day = getNotificationDayKey(item.timestamp)
      if (filters.date === 'today' && day !== today) return false
      if (filters.date === 'week' && (day === 'unknown' || day < weekStart || day > today)) return false
      if (filters.date === 'custom' && (day === 'unknown' || (filters.from && day < filters.from) || (filters.to && day > filters.to))) return false
      if (!term) return true
      return (
        item.title.toLowerCase().includes(term) ||
        item.subtitle.toLowerCase().includes(term)
      )
    })
  }, [notifications, filters, readIds, term])

  const hasFilters = Boolean(filters.read.length || filters.severity.length || filters.date !== 'all')
  const filterButton = <FilterPopover value={filters} onApply={setFilters} emptyValue={emptyFilters} groups={filterGroups} active={hasFilters} title="ตัวกรองการแจ้งเตือน" ariaLabel="ตัวกรองการแจ้งเตือน" mobile={isMobile} dateFilter />

  const visibleGroups = useMemo(() => {
    const groups = new Map()
    for (const item of visible) {
      const dayKey = getNotificationDayKey(item.timestamp)
      if (!groups.has(dayKey)) groups.set(dayKey, [])
      groups.get(dayKey).push(item)
    }
    return [...groups.entries()].map(([dayKey, items]) => ({
      key: dayKey,
      label: getNotificationDayLabel(dayKey),
      items,
    }))
  }, [visible])

  function markAsRead(id) {
    if (readIds.has(id)) return
    const next = new Set(readIds)
    next.add(id)
    persistReadIds(next)
  }

  function markAllAsRead() {
    if (!notifications.length) return
    const next = new Set(readIds)
    for (const item of notifications) next.add(item.id)
    persistReadIds(next)
  }

  return (
    <AppShell
      activePage="notifications"
      title="การแจ้งเตือน"
      query={query}
      onQueryChange={setQuery}
      searchAction={isMobile ? filterButton : null}
    >
      <div className="dash-grid risk-list-grid notifications-grid">
        <section className="dash-panel notifications-panel" aria-label="ศูนย์รวมการแจ้งเตือน" aria-busy={loading}>
        <header className="notifications-header">
          <UiButton unstyled
            type="button"
            className="notifications-mark-all"
            onClick={markAllAsRead}
            disabled={counts.unread === 0}
          >
            <Icon name="checkAll" size={16} />
            <span>อ่านทั้งหมด</span>
          </UiButton>

          <div>
            {!isMobile && filterButton}
          </div>
          
        </header>

        <div className="notifications-toolbar">
          <div className="notifications-feed-title">
            <strong>กิจกรรมล่าสุด</strong>
            <span>{visible.length} รายการ</span>
          </div>
        </div>

        {loading && notifications.length === 0 && (
          <p className="dash-empty notifications-empty" role="status">กำลังโหลดการแจ้งเตือน…</p>
        )}

        {!loading && allFailed && (
          <p className="dash-empty notifications-empty" role="alert">
            โหลดข้อมูลแจ้งเตือนไม่สำเร็จ กรุณาลองใหม่อีกครั้ง
          </p>
        )}

        {!loading && !allFailed && visible.length === 0 && (
          <p className="dash-empty notifications-empty">
            {term
              ? 'ไม่พบการแจ้งเตือนที่ตรงกับคำค้นหา'
              : hasFilters
                ? 'ไม่มีการแจ้งเตือนที่ตรงกับตัวกรอง'
                : 'ยังไม่มีการแจ้งเตือนในขณะนี้'}
          </p>
        )}

        {visibleGroups.length > 0 && (
          <div className="notifications-groups">
            {visibleGroups.map((group) => (
              <section className="notifications-group" key={group.key} aria-label={group.label}>
                <div className="notifications-group-heading">
                  <h3>{group.label}</h3>
                  <span>{group.items.length} รายการ</span>
                </div>
                <ul className="notifications-list">
                  {group.items.map((item) => {
              const isUnread = !readIds.has(item.id)
              return (
                <li
                  key={item.id}
                  className="notifications-item"
                  data-unread={isUnread}
                  data-category={item.category}
                  data-severity={item.severity}
                >
                  <span className="notifications-item-icon" aria-hidden="true">
                    <Icon name={item.icon} size={19} />
                  </span>
                  <div className="notifications-item-body">
                    <div className="notifications-item-top">
                      <strong>
                        {isUnread && <span className="notifications-unread-dot" aria-label="ยังไม่อ่าน" />}
                        {item.title}
                      </strong>
                    </div>
                    <div className="notifications-item-meta">
                      <span>{item.subtitle}</span>
                      {item.timestamp && (
                        <>
                          <span aria-hidden="true">·</span>
                          <time dateTime={item.timestamp}>
                            {captureTime.format(new Date(item.timestamp))}
                          </time>
                        </>
                      )}
                    </div>
                  </div>
                  <Link className="notifications-item-open" to={item.path} aria-label={`เปิด${item.destination} · ${item.subtitle}`} onClick={() => markAsRead(item.id)} />
                  {isUnread && <UiButton unstyled type="button" className="notifications-read-btn" onClick={() => markAsRead(item.id)}>อ่านแล้ว</UiButton>}
                </li>
              )
                  })}
                </ul>
              </section>
            ))}
          </div>
        )}
        </section>
      </div>
    </AppShell>
  )
}
