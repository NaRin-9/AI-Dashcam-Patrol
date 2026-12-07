import UiButton from '@/components/ui/Button'
import { useState } from 'react'
import GreetingBanner from '@/components/layout/app-shell/GreetingBanner'
import AppShell from '@/components/layout/app-shell/AppShell'
import { Link, Navigate, useSearchParams } from '@/routes/router'
import SurveyMap from '@/components/survey-map/SurveyMap'
import useSurvey from '@/hooks/useSurvey'
import './superadmin-dashboard.css'

export default function SuperadminDashboardPage() {
  const [searchParams] = useSearchParams()
  const requestedView = searchParams.get('view')

  // Backward compatibility redirect if accessed via query param
  if (requestedView === 'users') {
    return <Navigate to="/superadmin/users" replace />
  }
  if (requestedView === 'departments') {
    return <Navigate to="/superadmin/departments" replace />
  }

  // Time filter state: 'today' | 'week' | 'month' | 'last_month'
  const [timeFilter, setTimeFilter] = useState('month')

  // Alert category filter: 'all' | 'pending' | 'processing' | 'done'
  const [alertFilter, setAlertFilter] = useState('pending')
  const [alertSearch, setAlertSearch] = useState('')

  // Map data & selection
  const { data: mapData } = useSurvey()
  const [mapSelection, setMapSelection] = useState(null)

  // Mock / dynamic incidents alerts data
  const [incidents] = useState([
    {
      id: 'CASE-2026-081',
      poleCode: 'PEA-CNX-014',
      riskLevel: 'touching',
      status: 'pending',
      desc: 'กิ่งไม้สัมผัสแนวสายไฟแรงสูง เสี่ยงไฟดับลัดวงจร',
      location: [18.7883, 98.9853],
      timeAgo: '15 นาทีที่แล้ว',
      date: '2026-11-24',
    },
    {
      id: 'CASE-2026-079',
      poleCode: 'PEA-BKK-092',
      riskLevel: 'near',
      status: 'pending',
      desc: 'ต้นไม้ใกล้แนวสายไฟระยะต่ำกว่า 1.5 เมตร',
      location: [13.7563, 100.5018],
      timeAgo: '42 นาทีที่แล้ว',
      date: '2026-11-24',
    },
    {
      id: 'CASE-2026-072',
      poleCode: 'PEA-NMA-055',
      riskLevel: 'touching',
      status: 'processing',
      desc: 'ต้นไม้พาดสายดับเพลิง/แรงดันต่ำ รอทีมงานตัดแต่งกิ่ง',
      location: [14.9799, 102.0978],
      timeAgo: '2 ชั่วโมงที่แล้ว',
      date: '2026-11-23',
    },
    {
      id: 'CASE-2026-068',
      poleCode: 'PEA-HYI-102',
      riskLevel: 'near',
      status: 'processing',
      desc: 'กิ่งไม้เถาวัลย์พันหลักสายไฟ ทีมงานเข้าพื้นที่แล้ว',
      location: [7.0084, 100.4767],
      timeAgo: '3 ชั่วโมงที่แล้ว',
      date: '2026-11-23',
    },
    {
      id: 'CASE-2026-055',
      poleCode: 'PEA-BKK-011',
      riskLevel: 'touching',
      status: 'done',
      desc: 'ตัดแต่งกิ่งไม้เรียบร้อยแล้ว เสาไฟฟ้าปลอดภัย',
      location: [13.7367, 100.5231],
      timeAgo: '1 วันที่แล้ว',
      date: '2026-11-22',
    },
  ])

  // Computed alert counts
  const stats = {
    pending: incidents.filter((i) => i.status === 'pending').length,
    processing: incidents.filter((i) => i.status === 'processing').length,
    done: incidents.filter((i) => i.status === 'done').length,
  }

  // Filtered incidents
  const filteredAlerts = incidents.filter((item) => {
    const matchFilter = alertFilter === 'all' || item.status === alertFilter
    const q = alertSearch.toLowerCase().trim()
    const matchSearch =
      !q ||
      item.id.toLowerCase().includes(q) ||
      item.poleCode.toLowerCase().includes(q) ||
      item.desc.toLowerCase().includes(q)
    return matchFilter && matchSearch
  })

  return (
    <AppShell
      activePage="superadmin"
      title="ภาพรวมระบบ"
      query={alertSearch}
      onQueryChange={setAlertSearch}
    >
      <GreetingBanner
        action={
          <div className="superadmin-time-pills">
            <UiButton unstyled
              className={`superadmin-time-pill ${timeFilter === 'today' ? 'active' : ''}`}
              onClick={() => setTimeFilter('today')}
            >
              To day
            </UiButton>
            <UiButton unstyled
              className={`superadmin-time-pill ${timeFilter === 'week' ? 'active' : ''}`}
              onClick={() => setTimeFilter('week')}
            >
              This Week
            </UiButton>
            <UiButton unstyled
              className={`superadmin-time-pill ${timeFilter === 'month' ? 'active' : ''}`}
              onClick={() => setTimeFilter('month')}
            >
              This Month
            </UiButton>
            <UiButton unstyled
              className={`superadmin-time-pill ${timeFilter === 'last_month' ? 'active' : ''}`}
              onClick={() => setTimeFilter('last_month')}
            >
              Last Month
            </UiButton>
          </div>
        }
      />

      {/* 3 Stat Cards */}
      <div className="superadmin-stats-row">
        <div className="superadmin-stat-card pending">
          <div className="superadmin-stat-content">
            <span className="superadmin-stat-label">Pending</span>
            <strong className="superadmin-stat-number">{stats.pending}</strong>
          </div>
        </div>

        <div className="superadmin-stat-card processing">
          <div className="superadmin-stat-content">
            <span className="superadmin-stat-label">Processing</span>
            <strong className="superadmin-stat-number">{stats.processing}</strong>
          </div>
        </div>

        <div className="superadmin-stat-card done">
          <div className="superadmin-stat-content">
            <span className="superadmin-stat-label">Done</span>
            <strong className="superadmin-stat-number">{stats.done}</strong>
          </div>
        </div>
      </div>

      {/* Split Content: Left Map, Right Alerts */}
      <div className="superadmin-grid">
        <section className="superadmin-map-panel">
          <div className="superadmin-panel-header">
            <h2>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6" />
              </svg>
              แสดงแผนที่ (Survey Map)
            </h2>
            <Link
              to="/live-map"
              style={{ fontSize: '0.85rem', color: 'var(--sa-purple)', fontWeight: 600, textDecoration: 'none' }}
            >
              ขยายเต็มจอ ↗
            </Link>
          </div>
          <div className="superadmin-map-container">
            <SurveyMap data={mapData} selection={mapSelection} />
          </div>
          <div className="superadmin-map-caption">
            <span>📍 พิกัดสำรวจล่าสุดของการไฟฟ้าส่วนภูมิภาค</span>
            <span>สีแดง: สัมผัสแนวสายไฟ | สีส้ม: ใกล้แนวสายไฟ</span>
          </div>
        </section>

        <section className="superadmin-alerts-panel">
          <div className="superadmin-panel-header">
            <h2>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                <path d="M13.73 21a2 2 0 0 1-3.46 0" />
              </svg>
              แจ้งเตือน (Incidents)
            </h2>
            <div className="superadmin-alerts-tabs">
              <UiButton unstyled
                className={`superadmin-alert-tab tab-pending ${alertFilter === 'pending' ? 'active' : ''}`}
                onClick={() => setAlertFilter('pending')}
              >
                Pending
              </UiButton>
              <UiButton unstyled
                className={`superadmin-alert-tab tab-processing ${alertFilter === 'processing' ? 'active' : ''}`}
                onClick={() => setAlertFilter('processing')}
              >
                Processing
              </UiButton>
              <UiButton unstyled
                className={`superadmin-alert-tab tab-done ${alertFilter === 'done' ? 'active' : ''}`}
                onClick={() => setAlertFilter('done')}
              >
                Done
              </UiButton>
            </div>
          </div>

          <div className="superadmin-alerts-list">
            {filteredAlerts.length > 0 ? (
              filteredAlerts.map((item) => (
                <div
                  key={item.id}
                  className={`superadmin-alert-item ${mapSelection?.id === item.id ? 'selected' : ''}`}
                  onClick={() => setMapSelection({ id: item.id })}
                >
                  <span className={`superadmin-alert-badge badge-${item.status}`}>
                    {item.status}
                  </span>
                  <div className="superadmin-alert-info">
                    <div className="superadmin-alert-title">
                      <strong>{item.id} · {item.poleCode}</strong>
                      <time>{item.timeAgo}</time>
                    </div>
                    <p className="superadmin-alert-desc">{item.desc}</p>
                  </div>
                </div>
              ))
            ) : (
              <p style={{ textAlign: 'center', color: '#9ca3af', padding: '36px 16px', fontSize: '0.9rem' }}>
                ไม่มีรายการแจ้งเตือนในสถานะนี้
              </p>
            )}
          </div>
        </section>
      </div>
    </AppShell>
  )
}
