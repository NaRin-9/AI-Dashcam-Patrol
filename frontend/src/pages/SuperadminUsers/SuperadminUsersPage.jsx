import { useState, useEffect, useCallback } from 'react'
import AppShell from '@/components/layout/app-shell/AppShell'
import UserFormModal from '@/components/admin/UserFormModal'
import { showConfirm } from '@/components/ui/ConfirmDialog'
import { useAuth } from '@/contexts/AuthContext'
import { apiGet, apiPost, apiPut, apiDelete } from '@/services/api'
import UserIcon from '@/components/ui/UserIcon'
import './superadmin-users.css'

export default function SuperadminUsersPage() {
  const { user: currentUser } = useAuth()

  // Users management state
  const [users, setUsers] = useState([])
  const [loadingUsers, setLoadingUsers] = useState(false)
  const [userError, setUserError] = useState(null)
  const [userSearch, setUserSearch] = useState('')
  const [userRoleFilter, setUserRoleFilter] = useState('all')

  // Departments state (for assigning department to users)
  const [departments, setDepartments] = useState([])

  // User Modals state
  const [modalOpen, setModalOpen] = useState(false)
  const [modalMode, setModalMode] = useState('add')
  const [selectedUser, setSelectedUser] = useState(null)
  const [modalLoading, setModalLoading] = useState(false)
  const [modalError, setModalError] = useState(null)

  // User Form state
  const [formData, setFormData] = useState({
    username: '',
    email: '',
    firstName: '',
    lastName: '',
    departmentId: '',
    password: '',
    roleId: 1, // 1: user, 2: admin, 3: superadmin
    isActive: true,
  })

  // Fetch Users
  const fetchUsers = useCallback(async () => {
    try {
      setLoadingUsers(true)
      setUserError(null)
      const data = await apiGet('/admin/users')
      setUsers(data.users || [])
    } catch (err) {
      setUserError(err.message)
    } finally {
      setLoadingUsers(false)
    }
  }, [])

  // Fetch Departments
  const fetchDepartments = useCallback(async () => {
    try {
      const data = await apiGet('/departments')
      setDepartments(data.departments || [])
    } catch {
      // non-critical for user listing
    }
  }, [])

  useEffect(() => {
    fetchUsers()
    fetchDepartments()
  }, [fetchUsers, fetchDepartments])

  // Add User Handler
  async function handleAddUser(e) {
    e.preventDefault()
    setModalLoading(true)
    setModalError(null)
    try {
      await apiPost('/admin/users', {
        username: formData.username,
        email: formData.email,
        firstName: formData.firstName,
        lastName: formData.lastName,
        departmentId: formData.departmentId ? Number(formData.departmentId) : 0,
        password: formData.password,
        roleId: Number(formData.roleId),
      })
      setModalOpen(false)
      setFormData({
        username: '',
        email: '',
        firstName: '',
        lastName: '',
        departmentId: '',
        password: '',
        roleId: 1,
        isActive: true,
      })
      await fetchUsers()
      await fetchDepartments()
    } catch (err) {
      setModalError(err.message || 'ไม่สามารถเพิ่มผู้ใช้งานได้')
    } finally {
      setModalLoading(false)
    }
  }

  // Edit User Handler
  async function handleEditUser(e) {
    e.preventDefault()
    if (!selectedUser) return
    setModalLoading(true)
    setModalError(null)
    try {
      await apiPut(`/admin/users/${selectedUser.id}`, {
        username: formData.username,
        email: formData.email,
        firstName: formData.firstName,
        lastName: formData.lastName,
        departmentId: formData.departmentId ? Number(formData.departmentId) : 0,
        isActive: formData.isActive,
      })

      const originalRoleId = selectedUser.role === 'superadmin' ? 3 : selectedUser.role === 'admin' ? 2 : 1
      if (Number(formData.roleId) !== originalRoleId) {
        await apiPut(`/admin/users/${selectedUser.id}/role`, {
          roleId: Number(formData.roleId),
        })
      }

      setModalOpen(false)
      setSelectedUser(null)
      await fetchUsers()
      await fetchDepartments()
    } catch (err) {
      setModalError(err.message || 'ไม่สามารถแก้ไขข้อมูลได้')
    } finally {
      setModalLoading(false)
    }
  }

  // Delete User Handler
  async function handleDeleteUser(user) {
    if (!user) return
    try {
      await apiDelete(`/admin/users/${user.id}`)
      setSelectedUser(null)
      await fetchUsers()
      await fetchDepartments()
    } catch (err) {
      throw new Error(err.message || 'ไม่สามารถลบผู้ใช้งานได้')
    }
  }

  // Direct Role Change
  async function handleDirectRoleChange(userId, newRoleId) {
    try {
      await apiPut(`/admin/users/${userId}/role`, { roleId: Number(newRoleId) })
      await fetchUsers()
    } catch (err) {
      alert('เปลี่ยนบทบาทไม่สำเร็จ: ' + err.message)
    }
  }

  // Direct Toggle Active
  async function handleDirectToggleActive(userId, currentActive) {
    try {
      await apiPut(`/admin/users/${userId}`, { isActive: !currentActive })
      await fetchUsers()
    } catch (err) {
      alert('เปลี่ยนสถานะไม่สำเร็จ: ' + err.message)
    }
  }

  // Direct Department Change
  async function handleDirectDepartmentChange(userId, newDeptId) {
    try {
      await apiPut(`/admin/users/${userId}`, {
        departmentId: newDeptId ? Number(newDeptId) : 0,
      })
      await fetchUsers()
      await fetchDepartments()
    } catch (err) {
      alert('เปลี่ยนแผนกไม่สำเร็จ: ' + err.message)
    }
  }

  function openEditModal(u) {
    setSelectedUser(u)
    setFormData({
      username: u.username,
      email: u.email,
      firstName: u.firstName || '',
      lastName: u.lastName || '',
      departmentId: u.departmentId || '',
      password: '',
      roleId: u.role === 'superadmin' ? 3 : u.role === 'admin' ? 2 : 1,
      isActive: u.isActive,
    })
    setModalError(null)
    setModalMode('edit')
    setModalOpen(true)
  }

  // Filter users
  const filteredUsers = users.filter((u) => {
    const q = userSearch.toLowerCase().trim()
    const matchSearch =
      !q ||
      u.username?.toLowerCase().includes(q) ||
      u.email?.toLowerCase().includes(q) ||
      u.firstName?.toLowerCase().includes(q) ||
      u.lastName?.toLowerCase().includes(q) ||
      u.department?.toLowerCase().includes(q)

    const matchRole = userRoleFilter === 'all' || u.role === userRoleFilter
    return matchSearch && matchRole
  })

  return (
    <AppShell
      activePage="superadmin-users"
      title="จัดการผู้ใช้"
      query={userSearch}
      onQueryChange={setUserSearch}
    >
      <section className="superadmin-users-view">
        <div className="superadmin-users-header">
          <div>
            <h2>
              <UserIcon name="users" size={24} />
              <span>จัดการผู้ใช้งานในระบบ</span>
            </h2>
            <p>แอดมินสามารถเพิ่ม ลบ และแก้ไขสิทธิ์ได้ทั้ง User, Admin, และ Super Admin พร้อมระบุชื่อ-นามสกุล และแผนก</p>
          </div>
          <button
            className="superadmin-btn-primary"
            onClick={() => {
              setSelectedUser(null)
              setFormData({
                username: '',
                email: '',
                firstName: '',
                lastName: '',
                departmentId: '',
                password: '',
                roleId: 1,
                isActive: true,
              })
              setModalError(null)
              setModalMode('add')
              setModalOpen(true)
            }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            เพิ่มผู้ใช้งานใหม่
          </button>
        </div>

        {/* Role Filters */}
        <div className="superadmin-table-filters">
          <div className="superadmin-role-filter-pills">
            <button
              className={`superadmin-role-pill ${userRoleFilter === 'all' ? 'active' : ''}`}
              onClick={() => setUserRoleFilter('all')}
            >
              ทั้งหมด ({users.length})
            </button>
            <button
              className={`superadmin-role-pill ${userRoleFilter === 'user' ? 'active' : ''}`}
              onClick={() => setUserRoleFilter('user')}
            >
              User ({users.filter((u) => u.role === 'user').length})
            </button>
            <button
              className={`superadmin-role-pill ${userRoleFilter === 'admin' ? 'active' : ''}`}
              onClick={() => setUserRoleFilter('admin')}
            >
              Admin ({users.filter((u) => u.role === 'admin').length})
            </button>
            <button
              className={`superadmin-role-pill ${userRoleFilter === 'superadmin' ? 'active' : ''}`}
              onClick={() => setUserRoleFilter('superadmin')}
            >
              Super Admin ({users.filter((u) => u.role === 'superadmin').length})
            </button>
          </div>
        </div>

        {userError && (
          <div style={{ padding: '12px 16px', background: '#fee2e2', color: '#b91c1c', borderRadius: 8, marginBottom: 16 }}>
            {userError}
          </div>
        )}

        {/* Table */}
        {loadingUsers ? (
          <p style={{ textAlign: 'center', padding: 48, color: '#6b7280' }}>กำลังโหลดข้อมูลผู้ใช้...</p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="superadmin-table">
              <thead>
                <tr>
                  <th>ผู้ใช้งาน (User)</th>
                  <th>ชื่อ - นามสกุล</th>
                  <th>แผนก (Department)</th>
                  <th>อีเมล</th>
                  <th>บทบาท (Role)</th>
                  <th>สถานะ</th>
                  <th style={{ textAlign: 'center' }}>จัดการ</th>
                </tr>
              </thead>
              <tbody>
                {filteredUsers.map((u) => {
                  const isSelf = u.id === currentUser?.id
                  return (
                    <tr key={u.id}>
                      <td>
                        <div className="user-cell">
                          <div className="user-avatar-sm">
                            {u.username.charAt(0).toUpperCase()}
                          </div>
                          <div className="user-meta">
                            <strong>{u.username} {isSelf && <small style={{ color: 'var(--sa-purple)' }}>(คุณ)</small>}</strong>
                            <span>ID: {u.id.slice(0, 8)}...</span>
                          </div>
                        </div>
                      </td>
                      <td>
                        <strong>
                          {u.firstName || u.lastName ? `${u.firstName || ''} ${u.lastName || ''}`.trim() : '-'}
                        </strong>
                      </td>
                      <td>
                        <div style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}>
                          <span style={{
                            position: 'absolute',
                            left: 9,
                            display: 'flex',
                            alignItems: 'center',
                            pointerEvents: 'none',
                            color: u.departmentId ? 'var(--sa-purple)' : '#9ca3af',
                          }}>
                            <UserIcon name="buildingComplex" size={14} />
                          </span>
                          <select
                            value={u.departmentId || ''}
                            onChange={(e) => handleDirectDepartmentChange(u.id, e.target.value)}
                            style={{
                              padding: '5px 10px 5px 28px',
                              borderRadius: 8,
                              border: '1px solid var(--sa-border)',
                              fontSize: '0.85rem',
                              fontWeight: 600,
                              color: u.departmentId ? 'var(--sa-purple)' : '#6b7280',
                              background: u.departmentId ? '#fbf3fa' : '#f9fafb',
                              cursor: 'pointer',
                              maxWidth: 220,
                            }}
                          >
                            <option value="">-- ไม่ระบุแผนก --</option>
                            {departments.map((d) => (
                              <option key={d.id} value={d.id}>
                                {d.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      </td>
                      <td>{u.email}</td>
                      <td>
                        <select
                          value={u.role === 'superadmin' ? 3 : u.role === 'admin' ? 2 : 1}
                          onChange={(e) => handleDirectRoleChange(u.id, e.target.value)}
                          style={{
                            padding: '5px 10px',
                            borderRadius: 8,
                            border: '1px solid var(--sa-border)',
                            fontSize: '0.85rem',
                            fontWeight: 600,
                            color: u.role === 'superadmin' ? '#741270' : u.role === 'admin' ? '#c60da0' : '#4b5563',
                            background: u.role === 'superadmin' ? '#fbf3fa' : u.role === 'admin' ? '#fdf2f8' : '#f3f4f6',
                            cursor: 'pointer',
                          }}
                        >
                          <option value={1}>User (ผู้ใช้ทั่วไป)</option>
                          <option value={2}>Admin (ผู้ดูแล)</option>
                          <option value={3}>Super Admin (ผู้ดูแลสูงสุด)</option>
                        </select>
                      </td>
                      <td>
                        <button
                          onClick={() => handleDirectToggleActive(u.id, u.isActive)}
                          style={{
                            padding: '4px 12px',
                            borderRadius: 20,
                            border: 'none',
                            fontSize: '0.8rem',
                            fontWeight: 700,
                            cursor: 'pointer',
                            background: u.isActive ? '#d1fae5' : '#fee2e2',
                            color: u.isActive ? '#065f46' : '#991b1b',
                          }}
                        >
                          {u.isActive ? '● Active' : '○ Inactive'}
                        </button>
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <div style={{ display: 'inline-flex', gap: 8 }}>
                          <button
                            onClick={() => openEditModal(u)}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              padding: '6px 12px',
                              borderRadius: 6,
                              border: '1px solid var(--sa-border)',
                              background: '#ffffff',
                              color: '#374151',
                              fontSize: '0.82rem',
                              fontWeight: 600,
                              cursor: 'pointer',
                            }}
                            title="แก้ไขข้อมูล"
                          >
                            <UserIcon name="Pencil" size={14} />
                            <span>แก้ไข</span>
                          </button>
                          <button
                            onClick={() => {
                              showConfirm({
                                title: 'ยืนยันการลบผู้ใช้งาน',
                                content: `คุณแน่ใจหรือไม่ว่าต้องการลบผู้ใช้ "${u.username}" (${u.role})? บัญชีผู้ใช้นี้จะถูกลบออกจากระบบและไม่สามารถเข้าสู่ระบบได้อีกต่อไป`,
                                okText: 'ยืนยันลบผู้ใช้',
                                cancelText: 'ยกเลิก',
                                onConfirm: () => handleDeleteUser(u),
                              })
                            }}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              padding: '6px 12px',
                              borderRadius: 6,
                              border: 'none',
                              background: '#fee2e2',
                              color: '#b91c1c',
                              fontSize: '0.82rem',
                              fontWeight: 600,
                              cursor: 'pointer',
                            }}
                            title="ลบผู้ใช้"
                          >
                            <UserIcon name="Trash" size={14} />
                            <span>ลบ</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <UserFormModal
        open={modalOpen}
        mode={modalMode}
        username={selectedUser?.username || ''}
        formData={formData}
        departments={departments}
        onChange={setFormData}
        onSubmit={modalMode === 'edit' ? handleEditUser : handleAddUser}
        onCancel={() => setModalOpen(false)}
        loading={modalLoading}
        error={modalError}
      />
    </AppShell>
  )
}
