import UiButton from '@/components/ui/Button'
import { useState, useEffect, useCallback } from 'react'
import AppShell from '@/components/layout/app-shell/AppShell'
import UserFormModal from '@/components/admin/UserFormModal'
import { showConfirm } from '@/components/ui/ConfirmDialog'
import { useAuth } from '@/contexts/AuthContext'
import useMediaQuery from '@/hooks/useMediaQuery'
import { apiGet, apiPost, apiPut, apiDelete } from '@/services/api'
import UserIcon from '@/components/ui/UserIcon'
import SuperadminUsersDesktop from './SuperadminUsersDesktop'
import SuperadminUsersMobile from './SuperadminUsersMobile'
import './superadmin-users.css'

export default function SuperadminUsersPage() {
  const { user: currentUser } = useAuth()
  const isMobile = useMediaQuery('(max-width: 767px)')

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
    showConfirm({
      title: 'ยืนยันการเปลี่ยนบทบาท',
      content: 'คุณต้องการเปลี่ยนบทบาทของผู้ใช้งานรายนี้หรือไม่?',
      okText: 'ยืนยันเปลี่ยนบทบาท',
      okType: 'primary',
      onCancel: () => fetchUsers(),
      onConfirm: async () => {
        await apiPut(`/admin/users/${userId}/role`, { roleId: Number(newRoleId) })
        await fetchUsers()
      },
      errorMessage: 'เปลี่ยนบทบาทไม่สำเร็จ',
    })
  }

  // Direct Department Change
  async function handleDirectDepartmentChange(userId, newDeptId) {
    showConfirm({
      title: 'ยืนยันการเปลี่ยนแผนก',
      content: 'คุณต้องการเปลี่ยนแผนกของผู้ใช้งานรายนี้หรือไม่?',
      okText: 'ยืนยันเปลี่ยนแผนก',
      okType: 'primary',
      onCancel: () => fetchUsers(),
      onConfirm: async () => {
        await apiPut(`/admin/users/${userId}`, {
          departmentId: newDeptId ? Number(newDeptId) : 0,
        })
        await fetchUsers()
        await fetchDepartments()
      },
      errorMessage: 'เปลี่ยนแผนกไม่สำเร็จ',
    })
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

  function confirmDeleteUser(u) {
    showConfirm({
      title: 'ยืนยันการลบผู้ใช้งาน',
      content: `คุณแน่ใจหรือไม่ว่าต้องการลบผู้ใช้ "${u.username}" (${u.role})? บัญชีผู้ใช้นี้จะถูกลบออกจากระบบและไม่สามารถเข้าสู่ระบบได้อีกต่อไป`,
      okText: 'ยืนยันลบผู้ใช้',
      cancelText: 'ยกเลิก',
      errorMessage: 'ไม่สามารถลบผู้ใช้งานได้',
      onConfirm: () => handleDeleteUser(u),
    })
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

  const addUserButton = (
    <UiButton
      unstyled
      className="superadmin-btn-primary"
      aria-label="เพิ่มผู้ใช้งานใหม่"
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
      <span className="superadmin-add-user-full">เพิ่มผู้ใช้งานใหม่</span>
      <span className="superadmin-add-user-short">เพิ่มผู้ใช้</span>
    </UiButton>
  )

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
          {!isMobile && addUserButton}
        </div>

        {/* User list filters */}
        <div className={`superadmin-table-filters ${isMobile ? 'is-mobile' : ''}`}>
          {isMobile ? (
            <>
              <select
                className="superadmin-role-filter-select"
                aria-label="กรองผู้ใช้ตามบทบาท"
                value={userRoleFilter}
                onChange={(event) => setUserRoleFilter(event.target.value)}
              >
                <option value="all">ทั้งหมด ({users.length})</option>
                <option value="user">User ({users.filter((u) => u.role === 'user').length})</option>
                <option value="admin">Admin ({users.filter((u) => u.role === 'admin').length})</option>
                <option value="superadmin">Super Admin ({users.filter((u) => u.role === 'superadmin').length})</option>
              </select>
              {addUserButton}
            </>
          ) : (
          <div className="superadmin-role-filter-pills">
            <UiButton unstyled
              className={`superadmin-role-pill ${userRoleFilter === 'all' ? 'active' : ''}`}
              onClick={() => setUserRoleFilter('all')}
            >
              ทั้งหมด <span>{users.length}</span>
            </UiButton>
            <UiButton unstyled
              className={`superadmin-role-pill ${userRoleFilter === 'user' ? 'active' : ''}`}
              onClick={() => setUserRoleFilter('user')}
            >
              User <span>{users.filter((u) => u.role === 'user').length}</span>
            </UiButton>
            <UiButton unstyled
              className={`superadmin-role-pill ${userRoleFilter === 'admin' ? 'active' : ''}`}
              onClick={() => setUserRoleFilter('admin')}
            >
              Admin <span>{users.filter((u) => u.role === 'admin').length}</span>
            </UiButton>
            <UiButton unstyled
              className={`superadmin-role-pill ${userRoleFilter === 'superadmin' ? 'active' : ''}`}
              onClick={() => setUserRoleFilter('superadmin')}
            >
              Super Admin <span>{users.filter((u) => u.role === 'superadmin').length}</span>
            </UiButton>
          </div>
          )}
        </div>

        {userError && (
          <div className="sa-users-error" role="alert">
            {userError}
          </div>
        )}

        {/* Users List / Table */}
        {loadingUsers ? (
          <p className="sa-users-loading" role="status">กำลังโหลดข้อมูลผู้ใช้...</p>
        ) : isMobile ? (
          <SuperadminUsersMobile
            users={filteredUsers}
            departments={departments}
            currentUserId={currentUser?.id}
            onDepartmentChange={handleDirectDepartmentChange}
            onRoleChange={handleDirectRoleChange}
            onEdit={openEditModal}
            onDelete={confirmDeleteUser}
          />
        ) : (
          <SuperadminUsersDesktop
            users={filteredUsers}
            departments={departments}
            currentUserId={currentUser?.id}
            onDepartmentChange={handleDirectDepartmentChange}
            onRoleChange={handleDirectRoleChange}
            onEdit={openEditModal}
            onDelete={confirmDeleteUser}
          />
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
