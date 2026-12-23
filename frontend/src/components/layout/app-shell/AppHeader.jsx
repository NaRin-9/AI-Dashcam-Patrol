import UiButton from '@/components/ui/Button'
import { useEffect, useId, useRef, useState } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import { Link } from '@/routes/router'
import BackButton from '@/components/ui/BackButton'
import UserIcon from '@/components/ui/UserIcon'

const searchLabels = {
  cases: 'findCases',
  videos: 'findVideos',
  notifications: 'findAlerts',
  superadmin: 'findSystem',
  'superadmin-users': 'findUsers',
}

function AccountMenu() {
  const { user, avatar, isAdminOrAbove, isSuperadmin, logout } = useAuth()
  const menuRef = useRef(null)
  const displayName = [user.firstName?.trim(), user.lastName?.trim()].filter(Boolean).join(' ') || user.username
  const department = user.department?.trim() || 'ยังไม่ระบุแผนก'

  function closeMenu() {
    if (menuRef.current) menuRef.current.open = false
  }

  return (
    <details className="dash-account" ref={menuRef}>
      <summary>
        <b aria-hidden="true">{avatar ? <img src={`data:image/jpeg;base64,${avatar}`} alt="" /> : displayName.slice(0, 1).toUpperCase()}</b>
        <span className="dash-account-identity">
          <span className="dash-account-name" title={displayName}>{displayName}</span>
          <small className="dash-account-department" title={department}>{department}</small>
        </span>
      </summary>
      <div className="dash-account-menu">
        <Link className="dash-account-profile" to="/profile" onClick={closeMenu}>
          <strong>{displayName}</strong>
          <small>{department}</small>
        </Link>
        {displayName !== user.username && <small>ชื่อผู้ใช้ {user.username}</small>}
        <small>{user.email}</small>
        <small>{user.isActive ? 'เปิดใช้งาน' : 'ปิดใช้งาน'}</small>
        {user.createdAt && <small>สมัครเมื่อ {new Date(user.createdAt).toLocaleDateString('th-TH')}</small>}
        <Link to="/settings" onClick={closeMenu}>การตั้งค่า</Link>
        <UiButton unstyled onClick={logout}>ออกจากระบบ</UiButton>
      </div>
    </details>
  )
}

const pageTitleKeys = {
  overview: 'dashboard', map: 'map', cases: 'cases', videos: 'videos',
  notifications: 'notifications', profile: 'profile', admin: 'users',
  superadmin: 'systemOverview', 'superadmin-users': 'users', 'superadmin-departments': 'departments',
}

const dashboardBackLink = { to: '/dashboard', label: 'กลับหน้าภาพรวม' }
const superadminBackLink = { to: '/superadmin', label: 'กลับหน้าภาพรวมระบบ' }

const searchAriaLabels = {
  overview: 'ค้นหาจุดเสี่ยง',
  map: 'ค้นหาจุดเสี่ยง',
  cases: 'ค้นหาจุดเสี่ยง',
  'case-reviews': 'ค้นหางานตรวจรับ',
  videos: 'ค้นหาวิดีโอ',
  notifications: 'ค้นหาการแจ้งเตือน',
  superadmin: 'ค้นหาระบบ',
  'superadmin-users': 'ค้นหาผู้ใช้',
}

const searchPlaceholders = {
  overview: 'ค้นหารหัสเคส หรือรหัสเสาไฟ',
  map: 'ค้นหารหัสเคส หรือรหัสเสาไฟ',
  cases: 'ค้นหารหัสเคส หรือรหัสเสาไฟ',
  'case-reviews': 'ค้นหารหัสเคส หรือรหัสเสาไฟ',
  videos: 'ค้นหาชื่อไฟล์วิดีโอ',
  notifications: 'ค้นหาการแจ้งเตือน',
  superadmin: 'ค้นหาแผนก บทบาท หรือความเคลื่อนไหว',
  'superadmin-users': 'ค้นหาชื่อผู้ใช้ อีเมล หรือแผนก',
}

export default function AppHeader({ activePage, title, backLink, onBack, backLabel, query, onQueryChange, searchAction }) {
  const { isSuperadmin } = useAuth()
  const resolvedBackLink = backLink ?? (isSuperadmin ? superadminBackLink : dashboardBackLink)
  const searchLabel = searchAriaLabels[activePage] ?? 'ค้นหาจุดเสี่ยง'
  const searchPlaceholder = searchPlaceholders[activePage] ?? searchLabel
  const isMap = activePage === 'map'
  const hasSearch = Boolean(onQueryChange)
  const [searchExpanded, setSearchExpanded] = useState(false)
  const searchId = useId()
  const inputRef = useRef(null)
  const searchToggle = useRef(null)

  useEffect(() => {
    if (searchExpanded) inputRef.current?.focus()
  }, [searchExpanded])

  return (
    <header className={`dash-top${onBack ? ' dash-top--has-back-action' : ''}`} data-search={hasSearch}>
      {activePage !== 'overview' && activePage !== 'superadmin' && (
        <BackButton className={`dash-map-back${onBack ? ' dash-map-back--visible' : ''}`} to={onBack ? undefined : resolvedBackLink.to} onClick={onBack} label={backLabel || resolvedBackLink.label || 'กลับหน้าภาพรวม'} />
      )}
      <h1 className="dash-page-title">{title}</h1>
      {hasSearch && <div className="dash-search" id={searchId} data-expanded={searchExpanded}>
        <label>
          <UserIcon name="search" />
          <input
            ref={inputRef}
            type="search"
            aria-label={searchLabel}
            placeholder={searchPlaceholder}
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && searchExpanded && searchToggle.current?.getClientRects().length) {
                setSearchExpanded(false)
                searchToggle.current.focus()
              }
            }}
          />
        </label>
        {searchAction}
      </div>}
      <div className="dash-top-actions">
        {isMap && (
          <UiButton unstyled
            ref={searchToggle}
            className="dash-map-search-toggle"
            type="button"
            aria-label={searchExpanded ? 'ซ่อนการค้นหา' : searchLabel}
            aria-expanded={searchExpanded}
            aria-controls={searchId}
            onClick={() => setSearchExpanded((expanded) => !expanded)}
          >
            <UserIcon name="search" />
          </UiButton>
        )}
        <AccountMenu />
      </div>
    </header>
  )
}
