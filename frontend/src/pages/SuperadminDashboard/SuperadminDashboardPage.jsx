import { useState, useEffect, useCallback, useMemo } from 'react'
import { Plus } from 'lucide-react'
import UiButton from '@/components/ui/Button'
import StatCards from '@/components/ui/StatCards'
import GreetingBanner from '@/components/layout/app-shell/GreetingBanner'
import AppShell from '@/components/layout/app-shell/AppShell'
import UserFormModal from '@/components/admin/UserFormModal'
import DepartmentFormModal from '@/components/admin/DepartmentFormModal'
import { Link, Navigate, useSearchParams } from '@/routes/router'
import { apiGet, apiPost } from '@/services/api'
import './superadmin-dashboard.css'

const INITIAL_USER_FORM = {
  username: '',
  email: '',
  firstName: '',
  lastName: '',
  departmentId: '',
  password: '',
  roleId: 1,
  isActive: true,
}

const INITIAL_DEPT_FORM = {
  name: '',
  description: '',
}

const ROLE_META = {
  admin: { badge: 'Admin', label: 'ผู้ดูแลระบบ', tone: 'info' },
  user: { badge: 'User', label: 'ผู้ใช้งานทั่วไป', tone: 'ok' },
}

const MAX_VISIBLE_DEPARTMENTS = 5

/**
 * Format an ISO timestamp into a concise Thai relative-time label.
 */
function formatRelativeTime(isoValue) {
  if (!isoValue) return '-'
  const date = new Date(isoValue)
  if (Number.isNaN(date.getTime())) return '-'

  const diffMs = Date.now() - date.getTime()
  if (diffMs < 60 * 1000) return 'เมื่อสักครู่'

  const diffMinutes = Math.floor(diffMs / (60 * 1000))
  if (diffMinutes < 60) return `${diffMinutes} นาทีที่แล้ว`

  const diffHours = Math.floor(diffMinutes / 60)
  if (diffHours < 24) return `${diffHours} ชั่วโมงที่แล้ว`

  const diffDays = Math.floor(diffHours / 24)
  if (diffDays <= 30) return `${diffDays} วันที่แล้ว`

  return date.toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: 'numeric' })
}

/**
 * Compute sorted department rows (top N + overflow/unassigned summary) from real users & departments.
 */
function buildDepartmentRows(users, departments) {
  const countsByDept = new Map()
  let unassignedCount = 0

  for (const user of users) {
    if (user.departmentId) {
      countsByDept.set(user.departmentId, (countsByDept.get(user.departmentId) || 0) + 1)
    } else {
      unassignedCount += 1
    }
  }

  const sortedDepts = departments
    .map((dept) => ({
      id: `dept-${dept.id}`,
      name: dept.name,
      count: countsByDept.get(dept.id) || 0,
    }))
    .sort((a, b) => b.count - a.count)

  const rows = sortedDepts.slice(0, MAX_VISIBLE_DEPARTMENTS)
  const overflowCount = sortedDepts
    .slice(MAX_VISIBLE_DEPARTMENTS)
    .reduce((sum, item) => sum + item.count, 0)

  if (overflowCount > 0) {
    rows.push({
      id: 'dept-others',
      name: `แผนกอื่น ๆ (${sortedDepts.length - MAX_VISIBLE_DEPARTMENTS} แผนก)`,
      count: overflowCount,
    })
  }

  if (unassignedCount > 0) {
    rows.push({
      id: 'dept-unassigned',
      name: 'ยังไม่สังกัดแผนก',
      count: unassignedCount,
      muted: true,
    })
  }

  return { rows, unassignedCount }
}

/**
 * Compute user counts per role excluding superadmin.
 */
function buildRoleBreakdown(users, roles) {
  const counts = new Map()
  const activeCounts = new Map()

  for (const u of users) {
    const roleName = u.role || 'user'
    if (roleName === 'superadmin') continue
    counts.set(roleName, (counts.get(roleName) || 0) + 1)
    if (u.isActive) {
      activeCounts.set(roleName, (activeCounts.get(roleName) || 0) + 1)
    }
  }

  const orderedNames = []
  const roleList = Array.isArray(roles) ? roles : []
  for (const r of roleList) {
    if (r?.name && r.name !== 'superadmin' && !orderedNames.includes(r.name)) {
      orderedNames.push(r.name)
    }
  }
  for (const roleName of counts.keys()) {
    if (!orderedNames.includes(roleName)) {
      orderedNames.push(roleName)
    }
  }
  if (orderedNames.length === 0) {
    orderedNames.push('admin', 'user')
  }

  // Show higher-privilege roles first (e.g. admin before user)
  orderedNames.sort((a, b) => {
    const rank = (name) => (name === 'admin' ? 0 : name === 'user' ? 1 : 2)
    return rank(a) - rank(b)
  })

  const items = orderedNames.map((roleName) => {
    const meta = ROLE_META[roleName] || {
      badge: roleName,
      label: `บทบาท ${roleName}`,
      tone: 'neutral',
    }
    const count = counts.get(roleName) || 0
    const activeCount = activeCounts.get(roleName) || 0
    return {
      id: roleName,
      badge: meta.badge,
      label: meta.label,
      tone: meta.tone,
      count,
      activeCount,
    }
  })

  const totalNonSuperadmin = items.reduce((sum, item) => sum + item.count, 0)
  return { items, totalNonSuperadmin }
}

/**
 * Derive recent activity entries from user and department created/updated timestamps.
 */
function buildRecentActivities(users, departments) {
  const events = []

  for (const u of users) {
    const createdMs = new Date(u.createdAt).getTime()
    const updatedMs = new Date(u.updatedAt).getTime()
    const isUpdated = !Number.isNaN(updatedMs) && !Number.isNaN(createdMs) && updatedMs - createdMs > 5000
    const timestamp = isUpdated ? u.updatedAt : u.createdAt
    const sortMs = new Date(timestamp).getTime() || 0
    const target = u.email ? `${u.username} (${u.email})` : u.username

    events.push({
      id: `user-${u.id}`,
      tag: isUpdated ? 'อัปเดตผู้ใช้' : 'ผู้ใช้ใหม่',
      tone: isUpdated ? 'neutral' : 'purple',
      description: isUpdated
        ? `อัปเดตข้อมูลบัญชี ${target}${u.department ? ` · ${u.department}` : ''}`
        : `สร้างบัญชีผู้ใช้ ${target}`,
      timestamp,
      sortMs,
    })
  }

  for (const d of departments) {
    const createdMs = new Date(d.createdAt).getTime()
    const updatedMs = new Date(d.updatedAt).getTime()
    const isUpdated = !Number.isNaN(updatedMs) && !Number.isNaN(createdMs) && updatedMs - createdMs > 5000
    const timestamp = isUpdated ? d.updatedAt : d.createdAt
    const sortMs = new Date(timestamp).getTime() || 0

    events.push({
      id: `dept-${d.id}`,
      tag: isUpdated ? 'อัปเดตแผนก' : 'แผนกใหม่',
      tone: 'neutral',
      description: isUpdated
        ? `อัปเดตข้อมูลแผนก ${d.name}`
        : `เพิ่มแผนก ${d.name}`,
      timestamp,
      sortMs,
    })
  }

  return events.sort((a, b) => b.sortMs - a.sortMs).slice(0, 5)
}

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

  const [users, setUsers] = useState([])
  const [departments, setDepartments] = useState([])
  const [roles, setRoles] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [dashboardSearch, setDashboardSearch] = useState('')

  // Quick-add User modal state
  const [userModalOpen, setUserModalOpen] = useState(false)
  const [userFormData, setUserFormData] = useState(INITIAL_USER_FORM)
  const [userModalLoading, setUserModalLoading] = useState(false)
  const [userModalError, setUserModalError] = useState(null)

  // Quick-add Department modal state
  const [deptModalOpen, setDeptModalOpen] = useState(false)
  const [deptFormData, setDeptFormData] = useState(INITIAL_DEPT_FORM)
  const [deptModalLoading, setDeptModalLoading] = useState(false)
  const [deptModalError, setDeptModalError] = useState(null)

  const fetchDashboardData = useCallback(async () => {
    try {
      setLoading(true)
      setError(null)
      const [usersRes, deptsRes, rolesRes] = await Promise.all([
        apiGet('/admin/users'),
        apiGet('/departments'),
        apiGet('/roles').catch(() => ({ roles: [] })),
      ])
      setUsers(usersRes?.users || [])
      setDepartments(deptsRes?.departments || [])
      setRoles(rolesRes?.roles || [])
    } catch (err) {
      setError(err.message || 'ไม่สามารถโหลดข้อมูลภาพรวมระบบได้')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchDashboardData()
  }, [fetchDashboardData])

  async function handleAddUser(e) {
    e.preventDefault()
    setUserModalLoading(true)
    setUserModalError(null)
    try {
      await apiPost('/admin/users', {
        username: userFormData.username,
        email: userFormData.email,
        firstName: userFormData.firstName,
        lastName: userFormData.lastName,
        departmentId: userFormData.departmentId ? Number(userFormData.departmentId) : 0,
        password: userFormData.password,
        roleId: Number(userFormData.roleId),
      })
      setUserModalOpen(false)
      setUserFormData(INITIAL_USER_FORM)
      await fetchDashboardData()
    } catch (err) {
      setUserModalError(err.message || 'ไม่สามารถเพิ่มผู้ใช้งานได้')
    } finally {
      setUserModalLoading(false)
    }
  }

  async function handleAddDept(e) {
    e.preventDefault()
    setDeptModalLoading(true)
    setDeptModalError(null)
    try {
      await apiPost('/departments', deptFormData)
      setDeptModalOpen(false)
      setDeptFormData(INITIAL_DEPT_FORM)
      await fetchDashboardData()
    } catch (err) {
      setDeptModalError(err.message || 'ไม่สามารถเพิ่มแผนกได้')
    } finally {
      setDeptModalLoading(false)
    }
  }

  const totalUsers = users.length
  const activeUsers = useMemo(() => users.filter((u) => u.isActive).length, [users])
  const inactiveUsers = totalUsers - activeUsers
  const totalDepartments = departments.length

  const roleCounts = useMemo(() => {
    const counts = { superadmin: 0, admin: 0, user: 0 }
    for (const u of users) {
      if (u.role === 'superadmin') counts.superadmin += 1
      else if (u.role === 'admin') counts.admin += 1
      else counts.user += 1
    }
    return counts
  }, [users])

  const statItems = useMemo(() => {
    const countOrNull = (val) => (loading ? null : val)
    return [
      {
        key: 'total-users',
        kind: 'default',
        icon: 'users',
        label: 'ผู้ใช้ทั้งหมด',
        count: countOrNull(totalUsers),
        unit: 'คน',
        note: 'บัญชีผู้ใช้งานทั้งหมดในระบบ',
        to: '/superadmin/users',
      },
      {
        key: 'active-users',
        kind: 'active',
        icon: 'checkAll',
        label: 'ใช้งานอยู่',
        count: countOrNull(activeUsers),
        unit: 'คน',
        note: 'บัญชีที่เปิดใช้งานอยู่ในระบบ',
        to: '/superadmin/users',
      },
      {
        key: 'inactive-users',
        kind: 'level',
        level: inactiveUsers > 0 ? 'near' : 'default',
        icon: 'near',
        label: 'ปิดใช้งาน',
        count: countOrNull(inactiveUsers),
        unit: 'คน',
        note: inactiveUsers > 0 ? 'บัญชีที่ถูกปิดการใช้งานชั่วคราว' : 'ทุกบัญชีเปิดใช้งานปกติ',
        to: '/superadmin/users',
      },
      {
        key: 'departments',
        kind: 'videos',
        icon: 'departments',
        label: 'แผนก',
        count: countOrNull(totalDepartments),
        unit: 'แผนก',
        note: 'หน่วยงานทั้งหมดในองค์กร',
        to: '/superadmin/departments',
      },
    ]
  }, [loading, totalUsers, activeUsers, inactiveUsers, totalDepartments])
  const searchTerm = dashboardSearch.trim().toLowerCase()

  const { rows: departmentRows } = useMemo(
    () => {
      const built = buildDepartmentRows(users, departments)
      if (!searchTerm) return built
      return {
        ...built,
        rows: built.rows.filter((row) => row.name.toLowerCase().includes(searchTerm)),
      }
    },
    [users, departments, searchTerm],
  )

  const { items: roleBreakdownItems, totalNonSuperadmin } = useMemo(
    () => {
      const built = buildRoleBreakdown(users, roles)
      if (!searchTerm) return built
      return {
        ...built,
        items: built.items.filter(
          (item) =>
            item.label.toLowerCase().includes(searchTerm) ||
            item.badge.toLowerCase().includes(searchTerm),
        ),
      }
    },
    [users, roles, searchTerm],
  )

  const recentActivities = useMemo(
    () => {
      const all = buildRecentActivities(users, departments)
      if (!searchTerm) return all
      return all.filter(
        (item) =>
          item.tag.toLowerCase().includes(searchTerm) ||
          item.description.toLowerCase().includes(searchTerm),
      )
    },
    [users, departments, searchTerm],
  )

  return (
    <AppShell
      activePage="superadmin"
      title="ภาพรวมระบบ"
      query={dashboardSearch}
      onQueryChange={setDashboardSearch}
    >
      <div className="sa-overview">
        <GreetingBanner
          action={
            <div className="sa-overview-actions">
              <UiButton
                unstyled
                type="button"
                className="sa-action-btn sa-action-btn--secondary"
                onClick={() => {
                  setDeptFormData(INITIAL_DEPT_FORM)
                  setDeptModalError(null)
                  setDeptModalOpen(true)
                }}
              >
                <Plus size={16} aria-hidden="true" />
                <span>เพิ่มแผนก</span>
              </UiButton>
              <UiButton
                unstyled
                type="button"
                className="sa-action-btn sa-action-btn--primary"
                onClick={() => {
                  setUserFormData(INITIAL_USER_FORM)
                  setUserModalError(null)
                  setUserModalOpen(true)
                }}
              >
                <Plus size={16} aria-hidden="true" />
                <span>เพิ่มผู้ใช้</span>
              </UiButton>
            </div>
          }
        />

        {error && (
          <div className="sa-overview-error" role="alert">
            <span>{error}</span>
            <UiButton
              unstyled
              type="button"
              className="sa-overview-retry"
              onClick={fetchDashboardData}
            >
              ลองใหม่
            </UiButton>
          </div>
        )}

        {/* 4 KPI Cards (matching normal dashboard StatCards) */}
        <StatCards items={statItems} label="สรุปตัวเลขระบบ" />

        {/* Middle 2-Column Section */}
        <div className="sa-overview-grid">
          <section className="sa-panel" aria-labelledby="sa-dept-heading">
            <div className="sa-panel-header">
              <h2 id="sa-dept-heading">ผู้ใช้แยกตามแผนก</h2>
              <Link to="/superadmin/departments" className="sa-panel-link">
                จัดการแผนก →
              </Link>
            </div>

            {loading ? (
              <p className="sa-panel-empty" role="status">กำลังโหลดข้อมูล...</p>
            ) : departmentRows.length === 0 ? (
              <p className="sa-panel-empty">ยังไม่มีข้อมูลแผนกหรือผู้ใช้งาน</p>
            ) : (
              <ul className="sa-dept-list">
                {departmentRows.map((row) => (
                  <li
                    key={row.id}
                    className={`sa-dept-row ${row.muted ? 'is-muted' : ''}`}
                  >
                    <span className="sa-dept-name">{row.name}</span>
                    <strong className="sa-dept-count">{row.count}</strong>
                  </li>
                ))}
              </ul>
            )}

            <div className="sa-role-summary" aria-label="จำนวนผู้ใช้แยกตามบทบาท">
              <span>
                ผู้ใช้แยกตามบทบาท: ผู้ดูแลระบบสูงสุด {roleCounts.superadmin} · ผู้ดูแลระบบ {roleCounts.admin} · ผู้ใช้งาน {roleCounts.user}
              </span>
            </div>
          </section>

          <section className="sa-panel" aria-labelledby="sa-role-heading">
            <div className="sa-panel-header">
              <div>
                <h2 id="sa-role-heading">ผู้ใช้แยกตามบทบาท</h2>
                <p className="sa-panel-subtitle">ไม่รวมผู้ดูแลระบบสูงสุด</p>
              </div>
              <Link to="/superadmin/users" className="sa-panel-link">
                ดูผู้ใช้ทั้งหมด →
              </Link>
            </div>

            {loading ? (
              <p className="sa-panel-empty" role="status">กำลังโหลดข้อมูล...</p>
            ) : (
              <ul className="sa-role-list">
                {roleBreakdownItems.map((item) => (
                  <li key={item.id}>
                    <Link to="/superadmin/users" className="sa-role-row">
                      <span className={`sa-todo-badge tone-${item.tone}`}>
                        {item.badge}
                      </span>
                      <span className="sa-role-info">
                        <span className="sa-role-label">{item.label}</span>
                        <small className="sa-role-sub">เปิดใช้งาน {item.activeCount} คน</small>
                      </span>
                      <strong className="sa-role-count">{item.count} คน</strong>
                    </Link>
                  </li>
                ))}
              </ul>
            )}

            <div className="sa-role-summary" aria-label="สรุปจำนวนผู้ใช้ที่ไม่ใช่ผู้ดูแลระบบสูงสุด">
              <span>
                รวมผู้ใช้ (ไม่รวมผู้ดูแลระบบสูงสุด): {totalNonSuperadmin} จากทั้งหมด {totalUsers} คน
              </span>
            </div>
          </section>
        </div>

        {/* Bottom Activity Card */}
        <section className="sa-panel" aria-labelledby="sa-activity-heading">
          <div className="sa-panel-header">
            <div>
              <h2 id="sa-activity-heading">ความเคลื่อนไหวล่าสุด</h2>
              <p className="sa-panel-subtitle">อ้างอิงจากเวลาสร้างและอัปเดตข้อมูลผู้ใช้และแผนกล่าสุด</p>
            </div>
          </div>

          {loading ? (
            <p className="sa-panel-empty" role="status">กำลังโหลดข้อมูล...</p>
          ) : recentActivities.length === 0 ? (
            <p className="sa-panel-empty">ยังไม่มีความเคลื่อนไหวในระบบ</p>
          ) : (
            <ul className="sa-activity-list">
              {recentActivities.map((item) => (
                <li key={item.id} className="sa-activity-row">
                  <span className={`sa-activity-actor tone-${item.tone}`}>
                    {item.tag}
                  </span>
                  <span className="sa-activity-desc">{item.description}</span>
                  <time className="sa-activity-time" dateTime={item.timestamp}>
                    {formatRelativeTime(item.timestamp)}
                  </time>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <UserFormModal
        open={userModalOpen}
        mode="add"
        formData={userFormData}
        departments={departments}
        onChange={setUserFormData}
        onSubmit={handleAddUser}
        onCancel={() => setUserModalOpen(false)}
        loading={userModalLoading}
        error={userModalError}
      />

      <DepartmentFormModal
        open={deptModalOpen}
        mode="add"
        formData={deptFormData}
        onChange={setDeptFormData}
        onSubmit={handleAddDept}
        onCancel={() => setDeptModalOpen(false)}
        loading={deptModalLoading}
        error={deptModalError}
      />
    </AppShell>
  )
}
