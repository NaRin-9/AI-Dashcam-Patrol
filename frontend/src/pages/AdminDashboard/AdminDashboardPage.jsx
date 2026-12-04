import UiButton from '@/components/ui/Button'
import { useState, useEffect, useCallback } from 'react'
import AppShell from '@/components/layout/app-shell/AppShell'
import UserFormModal from '@/components/admin/UserFormModal'
import { showConfirm } from '@/components/ui/ConfirmDialog'
import { useAuth } from '@/contexts/AuthContext'
import { apiGet, apiPost, apiPut, apiDelete } from '@/services/api'

const card = {
  background: 'var(--ui-surface, #fff)',
  border: '1px solid var(--dash-line)',
  borderRadius: 16,
  padding: 'clamp(12px, 3vw, 28px)',
}

const roleBadge = (role) => ({
  display: 'inline-block',
  padding: '3px 12px',
  borderRadius: 20,
  fontSize: '0.8rem',
  fontWeight: 600,
  background: role === 'superadmin' ? 'var(--purple-dark)' : role === 'admin' ? '#c60da0' : 'var(--gold)',
  color: '#fff',
})

const th = {
  textAlign: 'left',
  padding: '10px 14px',
  fontSize: '0.85rem',
  fontWeight: 600,
  opacity: 0.7,
  borderBottom: '1px solid var(--dash-line)',
}

const td = {
  padding: '10px 14px',
  fontSize: '0.9rem',
  borderBottom: '1px solid var(--dash-line)',
}

export default function AdminDashboardPage() {
  const { user: currentUser } = useAuth()
  const [users, setUsers] = useState([])
  const [departments, setDepartments] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [updating, setUpdating] = useState(null)

  // Modals
  const [modalOpen, setModalOpen] = useState(false)
  const [modalMode, setModalMode] = useState('add')
  const [selectedUser, setSelectedUser] = useState(null)
  const [modalLoading, setModalLoading] = useState(false)
  const [modalError, setModalError] = useState(null)

  const [formData, setFormData] = useState({
    username: '',
    email: '',
    firstName: '',
    lastName: '',
    departmentId: '',
    password: '',
    roleId: 1,
    isActive: true,
  })

  const fetchUsers = useCallback(async () => {
    try {
      setLoading(true)
      setError(null)
      const data = await apiGet('/admin/users')
      setUsers(data.users || data || [])
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [])

  const fetchDepartments = useCallback(async () => {
    try {
      const data = await apiGet('/departments')
      setDepartments(data.departments || [])
    } catch {
      // non-blocking
    }
  }, [])

  useEffect(() => {
    fetchUsers()
    fetchDepartments()
  }, [fetchUsers, fetchDepartments])

  // Add User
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
    } catch (err) {
      setModalError(err.message || 'ไม่สามารถเพิ่มผู้ใช้งานได้')
    } finally {
      setModalLoading(false)
    }
  }

  // Edit User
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

      const origRoleId = selectedUser.role === 'superadmin' ? 3 : selectedUser.role === 'admin' ? 2 : 1
      if (Number(formData.roleId) !== origRoleId) {
        await apiPut(`/admin/users/${selectedUser.id}/role`, {
          roleId: Number(formData.roleId),
        })
      }

      setModalOpen(false)
      setSelectedUser(null)
      await fetchUsers()
    } catch (err) {
      setModalError(err.message || 'ไม่สามารถแก้ไขข้อมูลได้')
    } finally {
      setModalLoading(false)
    }
  }

  // Delete User
  async function handleDeleteUser(user = selectedUser) {
    if (!user) return
    try {
      await apiDelete(`/admin/users/${user.id}`)
      setSelectedUser(null)
      await fetchUsers()
    } catch (err) {
      throw new Error(err.message || 'ไม่สามารถลบผู้ใช้งานได้')
    }
  }

  // Change Role
  async function handleRoleChange(userId, newRoleId) {
    try {
      setUpdating(userId)
      await apiPut(`/admin/users/${userId}/role`, { roleId: Number(newRoleId) })
      await fetchUsers()
    } catch (err) {
      alert('เปลี่ยน role ไม่สำเร็จ: ' + err.message)
    } finally {
      setUpdating(null)
    }
  }

  // Toggle Active
  async function handleToggleActive(userId, isActive) {
    try {
      setUpdating(userId)
      await apiPut(`/admin/users/${userId}`, { isActive: !isActive })
      await fetchUsers()
    } catch (err) {
      alert('เปลี่ยนสถานะไม่สำเร็จ: ' + err.message)
    } finally {
      setUpdating(null)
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

  function openDeleteModal(u) {
    showConfirm({
      title: 'ยืนยันการลบผู้ใช้',
      content: `บัญชี ${u.username} จะถูกปิดการใช้งานและไม่สามารถเข้าสู่ระบบได้`,
      onConfirm: () => handleDeleteUser(u),
      errorMessage: 'ไม่สามารถลบผู้ใช้งานได้',
    })
  }

  return (
    <>
      <AppShell activePage="admin" title="จัดการผู้ใช้">
        <div style={{ maxWidth: 1100, margin: '0 auto', minWidth: 0 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24, flexWrap: 'wrap', gap: 16 }}>
            <div>
              <p style={{ opacity: 0.8, margin: '6px 0 0' }}>
                จัดการผู้ใช้งานในระบบ (เพิ่ม ลบ แก้ไข ทั้ง User, Admin, Super Admin พร้อมระบุชื่อ-นามสกุล และแผนก)
              </p>
            </div>
            <UiButton unstyled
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
              style={addBtn}
            >
              + เพิ่มผู้ใช้งานใหม่
            </UiButton>
          </div>

          <div style={card}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
              <h2 style={{ fontSize: '1.25rem', fontWeight: 600, margin: 0 }}>
                ผู้ใช้ทั้งหมด ({users.length})
              </h2>
              <UiButton unstyled onClick={fetchUsers} style={refreshBtn} disabled={loading}>
                {loading ? '⏳' : '🔄'} Refresh
              </UiButton>
            </div>

            {error && (
              <p style={{ color: 'var(--ui-danger, #b91c1c)', marginBottom: 16 }}>⚠️ {error}</p>
            )}

            {loading ? (
              <p style={{ opacity: 0.7, textAlign: 'center', padding: 32 }}>กำลังโหลด...</p>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr>
                      <th style={th}>Username</th>
                      <th style={th}>ชื่อ - นามสกุล</th>
                      <th style={th}>แผนก</th>
                      <th style={th}>Email</th>
                      <th style={th}>Role</th>
                      <th style={th}>สถานะ</th>
                      <th style={th}>การดำเนินการ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {users.map((u) => {
                      const isCurrentUser = u.id === currentUser?.id

                      return (
                        <tr key={u.id}>
                          <td style={td}>
                            <strong>{u.username}</strong>
                            {isCurrentUser && <span style={{ opacity: 0.6, fontSize: '0.8rem', marginLeft: 6 }}>(คุณ)</span>}
                          </td>
                          <td style={td}>
                            {u.firstName || u.lastName ? `${u.firstName || ''} ${u.lastName || ''}`.trim() : '-'}
                          </td>
                          <td style={td}>
                            {u.department ? (
                              <span style={{
                                display: 'inline-block',
                                padding: '2px 8px',
                                borderRadius: 6,
                                background: 'var(--ui-accent-soft, #f4e8f1)',
                                fontSize: '0.8rem',
                              }}>
                                🏢 {u.department}
                              </span>
                            ) : '-'}
                          </td>
                          <td style={td}>{u.email}</td>
                          <td style={td}>
                            <span style={roleBadge(u.role)}>{u.role}</span>
                          </td>
                          <td style={td}>{u.isActive ? '✅ Active' : '❌ Inactive'}</td>
                          <td style={td}>
                            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                              <select
                                value={u.role === 'superadmin' ? 3 : u.role === 'admin' ? 2 : 1}
                                onChange={(e) => handleRoleChange(u.id, Number(e.target.value))}
                                disabled={updating === u.id}
                                style={selectStyle}
                              >
                                <option value={1}>user</option>
                                <option value={2}>admin</option>
                                <option value={3}>superadmin</option>
                              </select>
                              <UiButton unstyled
                                onClick={() => handleToggleActive(u.id, u.isActive)}
                                disabled={updating === u.id}
                                style={{
                                  ...smallBtn,
                                  background: u.isActive ? '#b8044e' : '#1a8a4a',
                                }}
                              >
                                {u.isActive ? 'Deactivate' : 'Activate'}
                              </UiButton>
                              <UiButton unstyled
                                onClick={() => openEditModal(u)}
                                style={{ ...smallBtn, background: '#4b5563' }}
                              >
                                ✏️ แก้ไข
                              </UiButton>
                              <UiButton unstyled
                                onClick={() => openDeleteModal(u)}
                                style={{ ...smallBtn, background: '#dc2626' }}
                              >
                                🗑️ ลบ
                              </UiButton>
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </AppShell>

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
    </>
  )
}

const addBtn = {
  padding: '10px 20px',
  background: 'var(--purple)',
  color: '#fff',
  border: 'none',
  borderRadius: 10,
  fontWeight: 700,
  fontSize: '0.95rem',
  cursor: 'pointer',
}

const refreshBtn = {
  padding: '6px 16px',
  background: 'var(--ui-accent-soft, #f4e8f1)',
  color: 'var(--ui-accent, var(--purple-dark))',
  border: 'none',
  borderRadius: 8,
  fontWeight: 600,
  fontSize: '0.85rem',
  cursor: 'pointer',
}

const selectStyle = {
  padding: '5px 8px',
  borderRadius: 6,
  border: '1px solid var(--dash-line)',
  background: 'var(--ui-surface, #fff)',
  color: 'var(--ui-text, #302933)',
  fontSize: '0.8rem',
  cursor: 'pointer',
}

const smallBtn = {
  padding: '5px 12px',
  border: 'none',
  borderRadius: 6,
  color: '#fff',
  fontSize: '0.8rem',
  fontWeight: 600,
  cursor: 'pointer',
}
