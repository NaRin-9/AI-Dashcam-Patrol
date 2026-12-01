import { useCallback, useEffect, useMemo, useState } from 'react'
import AppShell from '@/components/layout/app-shell/AppShell'
import Icon from '@/components/ui/UserIcon'
import FilterPopover from '@/components/ui/FilterPopover'
import { useAuth } from '@/contexts/AuthContext'
import useSurvey from '@/hooks/useSurvey'
import useMediaQuery from '@/hooks/useMediaQuery'
import { Link } from '@/routes/router'
import { apiGet } from '@/services/api'
import { captureTime, riskLabels } from '@/utils/risk-case-format'
import './notifications.css'

const videoStatusText = {
  queued: { label: 'รอประมวลผล', detail: 'วิดีโออยู่ในคิวรอตรวจจับจุดเสี่ยงด้วย AI' },
  processing: { label: 'กำลังประมวลผล', detail: 'ระบบกำลังวิเคราะห์วิดีโอเพื่อค้นหาจุดเสี่ยง' },
  processed: { label: 'ประมวลผลแล้ว', detail: 'วิเคราะห์วิดีโอเสร็จสิ้น พร้อมตรวจสอบผลลัพธ์' },
  failed: { label: 'ประมวลผลไม่สำเร็จ', detail: 'ไม่สามารถวิเคราะห์ไฟล์วิดีโอนี้ได้ กรุณาตรวจสอบไฟล์' },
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

const filterOptions = {
  category: [{ value: 'risk', label: 'จุดเสี่ยง' }, { value: 'video', label: 'วิดีโอ' }],
  read: [{ value: 'unread', label: 'ยังไม่อ่าน' }, { value: 'read', label: 'อ่านแล้ว' }],
  severity: [
    { value: 'touching', label: 'สัมผัสแนวสายไฟ', category: 'risk' },
    { value: 'near', label: 'ใกล้แนวสายไฟ', category: 'risk' },
    ...Object.entries(videoStatusText).map(([value, item]) => ({ value, label: item.label, category: 'video' })),
  ],
}
const emptyFilters = () => ({ category: [], read: [], severity: [], date: 'all', from: '', to: '' })
const filterGroups = [
  { key: 'category', label: 'ประเภทแจ้งเตือน', options: filterOptions.category },
  { key: 'read', label: 'สถานะการอ่าน', options: filterOptions.read },
  { key: 'severity', label: 'สถานะหรือระดับ', options: (draft) => filterOptions.severity.filter((option) => !draft.category.length || draft.category.includes(option.category)) },
]

function updateFilterDependencies(next, group) {
  if (group !== 'category') return next
  return { ...next, severity: next.severity.filter((item) => !next.category.length || filterOptions.severity.some((option) => option.value === item && next.category.includes(option.category))) }
}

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
  const { user } = useAuth()
  const storageKey = readStorageKey(user?.id)
  const { data: surveyData, error: surveyError } = useSurvey()
  const isMobile = useMediaQuery('(max-width: 760px)')

  const [query, setQuery] = useState('')
  const [filters, setFilters] = useState(emptyFilters)
  const [videoState, setVideoState] = useState({ videos: [], loaded: false, error: false })
  const [readIds, setReadIds] = useState(() => loadReadIds(storageKey))

  useEffect(() => {
    setReadIds(loadReadIds(storageKey))
  }, [storageKey])

  useEffect(() => {
    const request = new AbortController()
    apiGet('/videos', { signal: request.signal })
      .then(({ videos }) => {
        if (!request.signal.aborted) {
          setVideoState({ videos: videos ?? [], loaded: true, error: false })
        }
      })
      .catch(() => {
        if (!request.signal.aborted) {
          setVideoState({ videos: [], loaded: true, error: true })
        }
      })
    return () => request.abort()
  }, [])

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
    const riskItems = (surveyData?.cases ?? []).map((item) => {
      const level = item.riskLevel === 'touching' ? 'touching' : 'near'
      const [longitude, latitude] = item.confirmedLocation ?? []
      const hasCoords = Number.isFinite(latitude) && Number.isFinite(longitude)
      return {
        id: `risk:${item.id}`,
        category: 'risk',
        severity: level,
        icon: 'alert',
        categoryLabel: 'จุดเสี่ยง',
        title: `ตรวจพบจุดเสี่ยง ${item.id}`,
        subtitle: item.poleId ? `เสาไฟ ${item.poleId}` : riskLabels[level] || 'จุดเสี่ยงแนวสายไฟ',
        description: hasCoords
          ? `ระดับ${riskLabels[level] || 'จุดเสี่ยง'} · พิกัด ${latitude.toFixed(5)}, ${longitude.toFixed(5)}`
          : `ระดับ${riskLabels[level] || 'จุดเสี่ยง'}`,
        badge: riskLabels[level] || 'จุดเสี่ยง',
        priorityLabel: level === 'touching' ? 'เร่งด่วน' : 'ควรตรวจสอบ',
        timestamp: item.capturedAt,
        timeMs: Date.parse(item.capturedAt) || 0,
        actionTo: `/risk-cases?case=${encodeURIComponent(item.id)}`,
        actionLabel: 'ดูจุดเสี่ยง',
      }
    })

    const videoItems = videoState.videos.map((video) => {
      const statusMeta = videoStatusText[video.status] ?? {
        label: 'อัปเดตวิดีโอ',
        detail: 'มีการอัปเดตสถานะวิดีโอ',
      }
      const sizeMb = (video.sizeBytes / (1024 * 1024)).toLocaleString('th-TH', { maximumFractionDigits: 1 })
      return {
        id: `video:${video.id}:${video.status}`,
        category: 'video',
        severity: video.status,
        icon: 'video',
        categoryLabel: 'วิดีโอ',
        title: video.name,
        subtitle: `${sizeMb} MB`,
        description: statusMeta.detail,
        badge: statusMeta.label,
        priorityLabel: video.status === 'failed' ? 'ต้องดำเนินการ' : video.status === 'processed' ? 'เสร็จแล้ว' : 'กำลังดำเนินการ',
        timestamp: video.createdAt,
        timeMs: Date.parse(video.createdAt) || 0,
        actionTo: `/my-videos?video=${encodeURIComponent(video.id)}`,
        actionLabel: 'ดูวิดีโอ',
      }
    })

    return [...riskItems, ...videoItems].sort((a, b) => b.timeMs - a.timeMs)
  }, [surveyData, videoState.videos])

  const loading = (!surveyData && !surveyError) || !videoState.loaded
  const allFailed = Boolean(surveyError && videoState.error)

  const counts = useMemo(() => {
    let risk = 0
    let video = 0
    let unread = 0
    for (const item of notifications) {
      if (item.category === 'risk') risk += 1
      if (item.category === 'video') video += 1
      if (!readIds.has(item.id)) unread += 1
    }
    return { all: notifications.length, risk, video, unread }
  }, [notifications, readIds])

  const term = query.trim().toLowerCase()
  const visible = useMemo(() => {
    const today = getNotificationDayKey(new Date().toISOString())
    const weekStart = getNotificationDayKey(new Date(Date.now() - 6 * 86400000).toISOString())
    return notifications.filter((item) => {
      if (filters.category.length && !filters.category.includes(item.category)) return false
      if (filters.read.length && !filters.read.includes(readIds.has(item.id) ? 'read' : 'unread')) return false
      if (filters.severity.length && !filters.severity.includes(item.severity)) return false
      const day = getNotificationDayKey(item.timestamp)
      if (filters.date === 'today' && day !== today) return false
      if (filters.date === 'week' && (day === 'unknown' || day < weekStart || day > today)) return false
      if (filters.date === 'custom' && (day === 'unknown' || (filters.from && day < filters.from) || (filters.to && day > filters.to))) return false
      if (!term) return true
      return (
        item.title.toLowerCase().includes(term) ||
        item.subtitle.toLowerCase().includes(term) ||
        item.description.toLowerCase().includes(term) ||
        item.badge.toLowerCase().includes(term)
      )
    })
  }, [notifications, filters, readIds, term])

  const hasFilters = Boolean(filters.category.length || filters.read.length || filters.severity.length || filters.date !== 'all')
  const filterButton = <FilterPopover value={filters} onApply={setFilters} emptyValue={emptyFilters} groups={filterGroups} active={hasFilters} title="ตัวกรองการแจ้งเตือน" ariaLabel="ตัวกรองการแจ้งเตือน" mobile={isMobile} onGroupChange={updateFilterDependencies} dateFilter />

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
          <button
            type="button"
            className="notifications-mark-all"
            onClick={markAllAsRead}
            disabled={counts.unread === 0}
          >
            <Icon name="checkAll" size={16} />
            <span>ทำเครื่องหมายอ่านทั้งหมด</span>
          </button>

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
                      <span className="notifications-badge" data-severity={item.severity}>
                        {item.badge}
                      </span>
                    </div>
                    <span className="notifications-item-category">
                      {item.categoryLabel} · {item.priorityLabel}
                    </span>
                    <p className="notifications-item-desc">{item.description}</p>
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
                  <div className="notifications-item-actions">
                    <Link
                      to={item.actionTo}
                      className="notifications-item-link"
                      aria-label={`${item.actionLabel} · ${item.title}`}
                      onClick={() => markAsRead(item.id)}
                    >
                      {item.actionLabel}
                    </Link>
                    {isUnread && (
                      <button
                        type="button"
                        className="notifications-read-btn"
                        onClick={() => markAsRead(item.id)}
                      >
                        อ่านแล้ว
                      </button>
                    )}
                  </div>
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
