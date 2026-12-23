import UiButton from '@/components/ui/Button'
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { gsap } from 'gsap'
import logo from '@/assets/pea-logo.png'
import { useAuth } from '@/contexts/AuthContext'
import useMediaQuery from '@/hooks/useMediaQuery'
import { Link } from '@/routes/router'
import UserIcon from '@/components/ui/UserIcon'
import { useNotificationAlerts } from '@/contexts/NotificationContext'
import { apiGet } from '@/services/api'
import './sidebar.css'

const roleLabels = {
  user: 'ผู้ใช้งาน',
  admin: 'ผู้ดูแลระบบ',
  superadmin: 'ผู้ดูแลระบบสูงสุด',
}

const patrolGroupItems = [
  { page: 'map', path: '/live-map', icon: 'mapPinned', label: 'แผนที่จุดเสี่ยง' },
  { page: 'cases', path: '/risk-cases', icon: 'pin', label: 'รายการจุดเสี่ยง' },
]

const myVideosItem = { page: 'videos', path: '/my-videos', icon: 'video', label: 'วิดีโอสำรวจ' }
const adminVideosItem = { ...myVideosItem, label: 'จัดการวิดีโอทั้งหมด' }
const aiStatusItem = { page: 'ai-status', path: '/ai-status', icon: 'cpu', label: 'สถานะ AI' }
const notificationsItem = { page: 'notifications', path: '/notifications', icon: 'notifications', label: 'การแจ้งเตือน' }
const reviewsItem = { page: 'reviews', path: '/reviews', icon: 'scanSearch', label: 'ตรวจสอบผล AI' }
const caseReviewsItem = { page: 'case-reviews', path: '/case-reviews', icon: 'clipboardCheck', label: 'ตรวจรับงานแก้ไข' }
const settingItem = { page: 'settings', path: '/settings', icon: 'settings', label: 'การตั้งค่า' }

const superadminGroupItems = [
  { page: 'superadmin-users', path: '/superadmin/users', icon: 'users', label: 'จัดการผู้ใช้' },
  { page: 'superadmin-departments', path: '/superadmin/departments', icon: 'departments', label: 'จัดการแผนก' },
]

// Keep rail size across route changes and page refreshes.
function savedRailState(key, fallback) {
  try {
    const saved = localStorage.getItem(key)
    return saved === null ? fallback : saved === 'true'
  } catch {
    return fallback
  }
}

function saveRailState(key, expanded) {
  try { localStorage.setItem(key, String(expanded)) } catch { /* Storage may be unavailable. */ }
}

const desktopRailKey = 'pea-patrol:sidebar:desktop-expanded'
const tabletRailKey = 'pea-patrol:sidebar:tablet-expanded'
let desktopRailExpanded = savedRailState(desktopRailKey, true)
let tabletRailExpanded = savedRailState(tabletRailKey, false)
let navGroupExpanded = true

function getNavigationConfig(isSuperadmin, isAdmin) {
  if (isSuperadmin) {
    return {
      homePath: '/superadmin',
      primary: [
        { page: 'superadmin', path: '/superadmin', icon: 'overview', label: 'ภาพรวมระบบ' },
      ],
      group: {
        id: 'system-management',
        icon: 'admin',
        label: 'การจัดการระบบ',
        items: superadminGroupItems,
      },
      trailing: [],
    }
  }

  return {
    homePath: '/dashboard',
    primary: [
      { page: 'overview', path: '/dashboard', icon: 'overview', label: 'ภาพรวม' },
    ],
    group: {
      id: 'patrol-survey',
      icon: 'patrol',
      label: 'สำรวจจุดเสี่ยง',
      items: isAdmin ? [patrolGroupItems[0], reviewsItem, caseReviewsItem] : patrolGroupItems,
    },
    trailing: [
      isAdmin ? adminVideosItem : myVideosItem,
      ...(isAdmin ? [aiStatusItem] : []),
      notificationsItem,
      settingItem
    ],
  }
}

export default function Sidebar({ activePage, className = '' }) {
  const { user, isSuperadmin, isAdmin, logout } = useAuth()
  const { unreadCount } = useNotificationAlerts()
  const hasSideRail = useMediaQuery('(width > 760px)')
  const isTablet = useMediaQuery('(width > 760px) and (width <= 1100px)')
  const [expanded, setExpanded] = useState(() => desktopRailExpanded)
  const [tabletExpanded, setTabletExpanded] = useState(() => tabletRailExpanded)
  const railExpanded = isTablet ? tabletExpanded : expanded
  const [groupOpen, setGroupOpen] = useState(() => navGroupExpanded)
  const [accountOpen, setAccountOpen] = useState(false)
  const [moreOpen, setMoreOpen] = useState(false)
  const [pendingReviews, setPendingReviews] = useState(0)
  const [pendingCaseReviews, setPendingCaseReviews] = useState(0)
  const rootRef = useRef(null)
  const accountRef = useRef(null)
  const moreTriggerRef = useRef(null)
  const moreMenuRef = useRef(null)
  const railMotion = useRef(null)
  const railId = useId()
  const groupPanelId = useId()
  const accountMenuId = useId()

  useLayoutEffect(() => {
    const root = rootRef.current
    const media = gsap.matchMedia()
    media.add('(width > 760px) and (prefers-reduced-motion: no-preference)', () => {
      const motion = gsap.fromTo(root, { '--sidebar-progress': 0 }, {
        '--sidebar-progress': 1,
        duration: 0.28,
        ease: 'power2.inOut',
        paused: true,
      })
      motion.progress(root.dataset.expanded === 'true' ? 0 : 1)
      railMotion.current = motion
      return () => { railMotion.current = null }
    })
    return () => media.revert()
  }, [])

  useLayoutEffect(() => {
    if (railExpanded) railMotion.current?.reverse()
    else railMotion.current?.play()
  }, [railExpanded])

  useEffect(() => {
    if (!isAdmin) return undefined
    let request
    function refreshReviews() {
      request?.abort()
      request = new AbortController()
      const { signal } = request
      Promise.resolve(apiGet('/reviews', { signal }))
        .then((res) => { if (!signal.aborted && res) setPendingReviews(res.items?.length ?? 0) })
        .catch(() => {})
      Promise.resolve(apiGet('/risk-cases', { signal }))
        .then((res) => {
          if (!signal.aborted && res) {
            const count = (res.cases ?? []).filter((item) => item.reviewStatus === 'pending').length
            setPendingCaseReviews(count)
          }
        })
        .catch(() => {})
    }
    refreshReviews()
    window.addEventListener('reviews-updated', refreshReviews)
    window.addEventListener('case-reviews-updated', refreshReviews)
    window.addEventListener('notification-updated', refreshReviews)
    window.addEventListener('focus', refreshReviews)
    return () => {
      request.abort()
      window.removeEventListener('reviews-updated', refreshReviews)
      window.removeEventListener('case-reviews-updated', refreshReviews)
      window.removeEventListener('notification-updated', refreshReviews)
      window.removeEventListener('focus', refreshReviews)
    }
  }, [isAdmin])

  useEffect(() => {
    if (!accountOpen) return undefined
    function handlePointerDown(event) {
      if (accountRef.current && !accountRef.current.contains(event.target)) {
        setAccountOpen(false)
      }
    }
    function handleKeyDown(event) {
      if (event.key === 'Escape') setAccountOpen(false)
    }
    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [accountOpen])

  useEffect(() => {
    if (!moreOpen) return undefined
    function handlePointerDown(event) {
      if (!moreTriggerRef.current?.contains(event.target) && !moreMenuRef.current?.contains(event.target)) {
        setMoreOpen(false)
      }
    }
    function handleKeyDown(event) {
      if (event.key === 'Escape') setMoreOpen(false)
    }
    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [moreOpen])

  function toggleExpanded() {
    if (isTablet) {
      tabletRailExpanded = !tabletExpanded
      saveRailState(tabletRailKey, tabletRailExpanded)
      setTabletExpanded(tabletRailExpanded)
      return
    }
    desktopRailExpanded = !expanded
    saveRailState(desktopRailKey, desktopRailExpanded)
    setExpanded(desktopRailExpanded)
  }

  function toggleGroup() {
    navGroupExpanded = !groupOpen
    setGroupOpen(navGroupExpanded)
  }

  const isCollapsed = hasSideRail && !railExpanded
  const railLabel = railExpanded ? 'ย่อเมนูด้านซ้าย' : 'ขยายเมนูด้านซ้าย'
  const navConfig = getNavigationConfig(isSuperadmin, isAdmin)
  const flatMobileItems = [
    ...navConfig.primary,
    ...navConfig.group.items,
    ...navConfig.trailing,
  ]
  const mobilePrimaryItems = isSuperadmin
    ? [navConfig.primary[0], ...superadminGroupItems]
    : isAdmin
      ? [navConfig.primary[0], patrolGroupItems[0], reviewsItem, notificationsItem]
      : [navConfig.primary[0], patrolGroupItems[1], patrolGroupItems[0], notificationsItem]
  const mobileMoreItems = flatMobileItems.filter((item) => !mobilePrimaryItems.some((primary) => primary.page === item.page))

  const displayName = [user?.firstName?.trim(), user?.lastName?.trim()].filter(Boolean).join(' ') || user?.username || 'ผู้ใช้งาน'
  const subtitle = user?.email?.trim() || user?.department?.trim() || roleLabels[user?.role] || ''
  const department = user?.department?.trim() || 'ยังไม่ระบุแผนก'
  const roleLabel = roleLabels[user?.role] || 'ผู้ใช้งาน'
  const initial = displayName.slice(0, 1).toUpperCase()
  const groupHasActive = navConfig.group.items.some((item) => item.page === activePage)

  function getBadgeCount(page) {
    if (page === 'notifications') return unreadCount
    if (page === 'reviews') return pendingReviews
    if (page === 'case-reviews') return pendingCaseReviews
    return 0
  }

  function getBadgeLabel(page, count) {
    if (page === 'notifications') return `${count} การแจ้งเตือนใหม่`
    if (page === 'reviews') return `${count} เฟรมรอตรวจสอบ`
    if (page === 'case-reviews') return `${count} งานรอตรวจรับ`
    return `${count} รายการ`
  }

  function renderNavLink({ page, path, icon, label }) {
    const badgeCount = getBadgeCount(page)
    return (
      <Link
        key={page}
        to={path}
        className="sidebar-link"
        aria-current={activePage === page ? 'page' : undefined}
        title={isCollapsed ? label : undefined}
        onClick={!hasSideRail ? () => setMoreOpen(false) : undefined}
      >
        <span className="sidebar-link-icon">
          <UserIcon name={icon} size={18} />
          {badgeCount > 0 && (
            <span className="sidebar-notification-badge" aria-label={getBadgeLabel(page, badgeCount)}>
              {badgeCount > 99 ? '99+' : badgeCount}
            </span>
          )}
        </span>
        <span className="sidebar-link-label">{label}</span>
      </Link>
    )
  }

  return (
    <div
      ref={rootRef}
      className={className ? `app-sidebar ${className}` : 'app-sidebar'}
      data-expanded={railExpanded}
    >
      <aside className="sidebar-rail" id={railId}>
        {hasSideRail && (
          <header className="sidebar-header">
            <Link
              to={navConfig.homePath}
              className="sidebar-brand"
              aria-label="หน้าแรก การไฟฟ้าส่วนภูมิภาค"
              title={isCollapsed ? 'การไฟฟ้าส่วนภูมิภาค' : undefined}
            >
              <span className="sidebar-brand-mark">
                <img src={logo} alt="" />
              </span>
              <span className="sidebar-brand-text">
                <strong>การไฟฟ้าส่วนภูมิภาค</strong>
                <small>AI Dashcam Patrol</small>
              </span>
            </Link>
            <UiButton unstyled
              type="button"
              className="sidebar-toggle"
              aria-controls={railId}
              aria-expanded={railExpanded}
              aria-label={railLabel}
              title={railLabel}
              onClick={toggleExpanded}
            >
              <UserIcon name={railExpanded ? 'sidebarCollapse' : 'sidebarExpand'} size={18} />
            </UiButton>
          </header>
        )}

        <nav className="sidebar-nav" aria-label="เมนูผู้ใช้งาน" data-more-open={!hasSideRail && moreOpen} style={!hasSideRail ? { '--mobile-nav-count': mobilePrimaryItems.length + 1 } : undefined}>
          {!hasSideRail ? (
            <>
              {mobilePrimaryItems.map(renderNavLink)}
              <UiButton unstyled ref={moreTriggerRef} type="button" className="sidebar-more-trigger" aria-expanded={moreOpen} onClick={() => setMoreOpen((open) => !open)}>
                <span className="sidebar-link-icon"><UserIcon name="more" size={21} /></span>
                <span className="sidebar-link-label">เพิ่มเติม</span>
              </UiButton>
            </>
          ) : isCollapsed ? (
            flatMobileItems.map(renderNavLink)
          ) : (
            <>
              {navConfig.primary.map(renderNavLink)}

              <div className="sidebar-group" data-open={groupOpen} data-active={groupHasActive}>
                <UiButton unstyled
                  type="button"
                  className="sidebar-group-trigger"
                  aria-expanded={groupOpen}
                  aria-controls={groupPanelId}
                  onClick={toggleGroup}
                >
                  <UserIcon name={navConfig.group.icon} size={18} />
                  <span className="sidebar-link-label">{navConfig.group.label}</span>
                  <UserIcon name="chevronDown" size={16} className="sidebar-group-chevron" />
                </UiButton>
                {groupOpen && (
                  <div className="sidebar-group-items" id={groupPanelId}>
                    {navConfig.group.items.map((item) => {
                      const subBadge = getBadgeCount(item.page)
                      return (
                        <Link
                          key={item.page}
                          to={item.path}
                          className="sidebar-sublink"
                          aria-current={activePage === item.page ? 'page' : undefined}
                        >
                          <span>{item.label}</span>
                          {subBadge > 0 && (
                            <span className="sidebar-sublink-badge" aria-label={getBadgeLabel(item.page, subBadge)}>
                              {subBadge > 99 ? '99+' : subBadge}
                            </span>
                          )}
                        </Link>
                      )
                    })}
                  </div>
                )}
              </div>

              {navConfig.trailing.map(renderNavLink)}
            </>
          )}
        </nav>

        {!hasSideRail && moreOpen && (
          <div ref={moreMenuRef} className="sidebar-mobile-more" role="dialog" aria-label="เมนูเพิ่มเติม">
            <div className="sidebar-mobile-more-header">
              <strong>เมนูเพิ่มเติม</strong>
              <UiButton unstyled type="button" aria-label="ปิดเมนู" onClick={() => setMoreOpen(false)}>×</UiButton>
            </div>
            {mobileMoreItems.map(({ page, path, icon, label }) => (
              <Link key={page} to={path} className="sidebar-mobile-more-link" onClick={() => setMoreOpen(false)} aria-current={activePage === page ? 'page' : undefined}>
                <UserIcon name={icon} size={19} />
                <span>{label}</span>
              </Link>
            ))}
            <Link to="/profile" className="sidebar-mobile-more-link" onClick={() => setMoreOpen(false)} aria-current={activePage === 'profile' ? 'page' : undefined}>
              <UserIcon name="users" size={19} /><span>โปรไฟล์</span>
            </Link>
            {!flatMobileItems.some((item) => item.path === '/settings') && (
              <Link to="/settings" className="sidebar-mobile-more-link" onClick={() => setMoreOpen(false)} aria-current={activePage === 'settings' ? 'page' : undefined}>
                <UserIcon name="settings" size={19} /><span>การตั้งค่า</span>
              </Link>
            )}
            <UiButton unstyled type="button" className="sidebar-mobile-more-link" onClick={logout}>
              <UserIcon name="logout" size={19} /><span>ออกจากระบบ</span>
            </UiButton>
          </div>
        )}

        {hasSideRail && user && (
          <footer className="sidebar-footer" ref={accountRef}>
            {accountOpen && (
              <div className="sidebar-account-menu" id={accountMenuId} role="region" aria-label="ข้อมูลบัญชีผู้ใช้">
                <div className="sidebar-account-meta">
                  <strong>{displayName}</strong>
                  <small>{roleLabel} · {department}</small>
                  {user.email && <small>{user.email}</small>}
                </div>
                <div className="sidebar-account-actions">
                  <Link to="/profile" onClick={() => setAccountOpen(false)}>โปรไฟล์</Link>
                  <Link to="/settings" onClick={() => setAccountOpen(false)}>การตั้งค่า</Link>
                  <UiButton unstyled type="button" onClick={() => { setAccountOpen(false); logout() }}>
                    <UserIcon name="logout" size={16} />
                    <span>ออกจากระบบ</span>
                  </UiButton>
                </div>
              </div>
            )}

            <UiButton unstyled
              type="button"
              className="sidebar-user-trigger"
              aria-expanded={accountOpen}
              aria-controls={accountMenuId}
              title={isCollapsed ? `${displayName} (${department})` : undefined}
              onClick={() => setAccountOpen((open) => !open)}
            >
              <span className="sidebar-user-avatar" aria-hidden="true">
                {initial}
                <i className={user.isActive ? 'is-active' : ''} />
              </span>
              <span className="sidebar-user-info">
                <span className="sidebar-user-name">{displayName}</span>
                <small className="sidebar-user-sub">{subtitle}</small>
              </span>
              <UserIcon name="arrow" size={16} className="sidebar-user-chevron" />
            </UiButton>
          </footer>
        )}
      </aside>
    </div>
  )
}
