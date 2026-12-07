import UiButton from '@/components/ui/Button'
import { useState, useEffect, useCallback } from 'react'
import AppShell from '@/components/layout/app-shell/AppShell'
import DepartmentFormModal from '@/components/admin/DepartmentFormModal'
import { showConfirm } from '@/components/ui/ConfirmDialog'
import useMediaQuery from '@/hooks/useMediaQuery'
import { apiGet, apiPost, apiPut, apiDelete } from '@/services/api'
import UserIcon from '@/components/ui/UserIcon'
import SuperadminDepartmentsMobile from './SuperadminDepartmentsMobile'
import './superadmin-departments.css'

export default function SuperadminDepartmentsPage() {
  const isMobile = useMediaQuery('(max-width: 767px)')

  // Departments state
  const [departments, setDepartments] = useState([])
  const [loadingDepts, setLoadingDepts] = useState(false)
  const [deptError, setDeptError] = useState(null)

  // Department Modals state
  const [modalOpen, setModalOpen] = useState(false)
  const [modalMode, setModalMode] = useState('add')
  const [selectedDept, setSelectedDept] = useState(null)
  const [deptFormData, setDeptFormData] = useState({ name: '', description: '' })
  const [modalLoading, setModalLoading] = useState(false)
  const [modalError, setModalError] = useState(null)

  // Fetch Departments
  const fetchDepartments = useCallback(async () => {
    try {
      setLoadingDepts(true)
      setDeptError(null)
      const data = await apiGet('/departments')
      setDepartments(data.departments || [])
    } catch (err) {
      setDeptError(err.message)
    } finally {
      setLoadingDepts(false)
    }
  }, [])

  useEffect(() => {
    fetchDepartments()
  }, [fetchDepartments])

  // Department Handlers
  async function handleAddDept(e) {
    e.preventDefault()
    setModalLoading(true)
    setModalError(null)
    try {
      await apiPost('/departments', deptFormData)
      setModalOpen(false)
      setDeptFormData({ name: '', description: '' })
      await fetchDepartments()
    } catch (err) {
      setModalError(err.message || 'ไม่สามารถเพิ่มแผนกได้')
    } finally {
      setModalLoading(false)
    }
  }

  async function handleEditDept(e) {
    e.preventDefault()
    if (!selectedDept) return
    setModalLoading(true)
    setModalError(null)
    try {
      await apiPut(`/departments/${selectedDept.id}`, deptFormData)
      setModalOpen(false)
      setSelectedDept(null)
      await fetchDepartments()
    } catch (err) {
      setModalError(err.message || 'ไม่สามารถแก้ไขแผนกได้')
    } finally {
      setModalLoading(false)
    }
  }

  async function handleDeleteDept(department) {
    if (!department) return
    try {
      await apiDelete(`/departments/${department.id}`)
      setSelectedDept(null)
      await fetchDepartments()
    } catch (err) {
      throw new Error(err.message || 'ไม่สามารถลบแผนกได้')
    }
  }

  function openEditDeptModal(dept) {
    setSelectedDept(dept)
    setDeptFormData({
      name: dept.name,
      description: dept.description || '',
    })
    setModalError(null)
    setModalMode('edit')
    setModalOpen(true)
  }

  function confirmDeleteDept(dept) {
    showConfirm({
      title: 'ยืนยันการลบแผนก',
      content: `คุณแน่ใจหรือไม่ว่าต้องการลบแผนก "${dept.name}"? ผู้ใช้งานที่สังกัดแผนกนี้ (${dept.userCount || 0} คน) จะถูกปลดสังกัดแผนกโดยอัตโนมัติ (ไม่ถูกลบบัญชี)`,
      okText: 'ยืนยันลบแผนก',
      cancelText: 'ยกเลิก',
      onConfirm: () => handleDeleteDept(dept),
    })
  }

  return (
    <AppShell
      activePage="superadmin-departments"
      title="จัดการแผนก"
    >
      <section className="superadmin-departments-view">
        <div className="superadmin-departments-header">
          <div>
            <h2>
              <UserIcon name="buildingComplex" size={24} />
              <span>การจัดการแผนก (Department Management)</span>
            </h2>
            <p>เพิ่ม ลบ แก้ไขแผนกต่างๆ ในสังกัดการไฟฟ้าส่วนภูมิภาค เพื่อผูกกับข้อมูลเจ้าหน้าที่</p>
          </div>
          <UiButton unstyled
            className="superadmin-btn-primary"
            onClick={() => {
              setSelectedDept(null)
              setDeptFormData({ name: '', description: '' })
              setModalError(null)
              setModalMode('add')
              setModalOpen(true)
            }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            เพิ่มแผนกใหม่
          </UiButton>
        </div>

        {deptError && (
          <div style={{ padding: '12px 16px', background: '#fee2e2', color: '#b91c1c', borderRadius: 8, marginBottom: 16 }}>
            {deptError}
          </div>
        )}

        {loadingDepts ? (
          <p style={{ textAlign: 'center', padding: 48, color: '#6b7280' }}>กำลังโหลดข้อมูลแผนก...</p>
        ) : isMobile ? (
          <SuperadminDepartmentsMobile
            departments={departments}
            onEdit={openEditDeptModal}
            onDelete={confirmDeleteDept}
          />
        ) : (
          <div className="superadmin-table-wrap">
            <table className="superadmin-table">
              <thead>
                <tr>
                  <th style={{ width: 80 }}>รหัส</th>
                  <th>ชื่อแผนก (Department Name)</th>
                  <th>รายละเอียด (Description)</th>
                  <th className="sa-col-center" style={{ width: 140 }}>จำนวนสมาชิก</th>
                  <th className="sa-col-center" style={{ width: 180 }}>จัดการ</th>
                </tr>
              </thead>
              <tbody>
                {departments.map((dept) => (
                  <tr key={dept.id}>
                    <td data-label="รหัส"><strong>#{dept.id}</strong></td>
                    <td data-label="ชื่อแผนก">
                      <strong className="sa-dept-name">{dept.name}</strong>
                    </td>
                    <td data-label="รายละเอียด" className="sa-dept-desc">
                      {dept.description || '-'}
                    </td>
                    <td data-label="จำนวนสมาชิก" className="sa-col-center">
                      <span className="sa-dept-count">
                        <UserIcon name="users" size={14} />
                        <span>{dept.userCount || 0} คน</span>
                      </span>
                    </td>
                    <td className="sa-col-center sa-cell-actions">
                      <div className="sa-row-actions">
                        <UiButton unstyled
                          type="button"
                          className="sa-btn-edit"
                          onClick={() => openEditDeptModal(dept)}
                        >
                          <UserIcon name="Pencil" size={14} />
                          <span>แก้ไข</span>
                        </UiButton>
                        <UiButton unstyled
                          type="button"
                          className="sa-btn-delete"
                          onClick={() => confirmDeleteDept(dept)}
                        >
                          <UserIcon name="Trash" size={14} />
                          <span>ลบ</span>
                        </UiButton>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <DepartmentFormModal
        open={modalOpen}
        mode={modalMode}
        departmentName={selectedDept?.name || ''}
        formData={deptFormData}
        onChange={setDeptFormData}
        onSubmit={modalMode === 'edit' ? handleEditDept : handleAddDept}
        onCancel={() => setModalOpen(false)}
        loading={modalLoading}
        error={modalError}
      />
    </AppShell>
  )
}
