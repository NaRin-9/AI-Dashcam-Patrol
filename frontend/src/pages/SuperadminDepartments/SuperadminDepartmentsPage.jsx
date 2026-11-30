import { useState, useEffect, useCallback } from 'react'
import AppShell from '@/components/layout/app-shell/AppShell'
import { showConfirm } from '@/components/ui/ConfirmDialog'
import { apiGet, apiPost, apiPut, apiDelete } from '@/services/api'
import UserIcon from '@/components/ui/UserIcon'
import './superadmin-departments.css'

export default function SuperadminDepartmentsPage() {
  // Departments state
  const [departments, setDepartments] = useState([])
  const [loadingDepts, setLoadingDepts] = useState(false)
  const [deptError, setDeptError] = useState(null)

  // Department Modals state
  const [showAddDeptModal, setShowAddDeptModal] = useState(false)
  const [showEditDeptModal, setShowEditDeptModal] = useState(false)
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
      setShowAddDeptModal(false)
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
      setShowEditDeptModal(false)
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
    setShowEditDeptModal(true)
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
          <button
            className="superadmin-btn-primary"
            onClick={() => {
              setDeptFormData({ name: '', description: '' })
              setModalError(null)
              setShowAddDeptModal(true)
            }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <line x1="12" y1="5" x2="12" y2="19" />
              <line x1="5" y1="12" x2="19" y2="12" />
            </svg>
            + เพิ่มแผนกใหม่
          </button>
        </div>

        {deptError && (
          <div style={{ padding: '12px 16px', background: '#fee2e2', color: '#b91c1c', borderRadius: 8, marginBottom: 16 }}>
            {deptError}
          </div>
        )}

        {loadingDepts ? (
          <p style={{ textAlign: 'center', padding: 48, color: '#6b7280' }}>กำลังโหลดข้อมูลแผนก...</p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="superadmin-table">
              <thead>
                <tr>
                  <th style={{ width: 80 }}>รหัส</th>
                  <th>ชื่อแผนก (Department Name)</th>
                  <th>รายละเอียด (Description)</th>
                  <th style={{ textAlign: 'center', width: 140 }}>จำนวนสมาชิก</th>
                  <th style={{ textAlign: 'center', width: 180 }}>จัดการ</th>
                </tr>
              </thead>
              <tbody>
                {departments.map((dept) => (
                  <tr key={dept.id}>
                    <td><strong>#{dept.id}</strong></td>
                    <td>
                      <strong style={{ color: 'var(--sa-purple)', fontSize: '0.95rem' }}>{dept.name}</strong>
                    </td>
                    <td style={{ color: '#4b5563' }}>{dept.description || '-'}</td>
                    <td style={{ textAlign: 'center' }}>
                      <span style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        padding: '2px 10px',
                        borderRadius: 12,
                        background: '#e0e7ff',
                        color: '#3730a3',
                        fontSize: '0.8rem',
                        fontWeight: 700,
                      }}>
                        <UserIcon name="users" size={14} />
                        <span>{dept.userCount || 0} คน</span>
                      </span>
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      <div style={{ display: 'inline-flex', gap: 8 }}>
                        <button
                          onClick={() => openEditDeptModal(dept)}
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
                        >
                          <UserIcon name="Pencil" size={14} />
                          <span>แก้ไข</span>
                        </button>
                        <button
                          onClick={() => {
                            showConfirm({
                              title: 'ยืนยันการลบแผนก',
                              message: `คุณแน่ใจหรือไม่ว่าต้องการลบแผนก "${dept.name}"?\n\nผู้ใช้งานที่สังกัดแผนกนี้ (${dept.userCount || 0} คน) จะถูกปลดสังกัดแผนกโดยอัตโนมัติ (ไม่ถูกลบบัญชี)`,
                              confirmLabel: 'ยืนยันลบแผนก',
                              cancelLabel: 'ยกเลิก',
                              isDanger: true,
                              onConfirm: () => handleDeleteDept(dept),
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
                        >
                          <UserIcon name="Trash" size={14} />
                          <span>ลบ</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* ================= MODAL: ADD DEPARTMENT ================= */}
      {showAddDeptModal && (
        <div className="superadmin-modal-overlay" onClick={() => setShowAddDeptModal(false)}>
          <div className="superadmin-modal" onClick={(e) => e.stopPropagation()}>
            <div className="superadmin-modal-header">
              <h3>
                <UserIcon name="buildingComplex" size={18} />
                <span>เพิ่มแผนกใหม่</span>
              </h3>
              <button className="superadmin-modal-close" onClick={() => setShowAddDeptModal(false)}>×</button>
            </div>
            <form onSubmit={handleAddDept}>
              <div className="superadmin-modal-body">
                {modalError && (
                  <div style={{ padding: '8px 12px', background: '#fee2e2', color: '#b91c1c', borderRadius: 6, fontSize: '0.85rem' }}>
                    {modalError}
                  </div>
                )}
                <div className="superadmin-form-group">
                  <label>ชื่อแผนก (Department Name) *</label>
                  <input
                    type="text"
                    required
                    placeholder="เช่น แผนกปฏิบัติการและบำรุงรักษา"
                    value={deptFormData.name}
                    onChange={(e) => setDeptFormData({ ...deptFormData, name: e.target.value })}
                  />
                </div>
                <div className="superadmin-form-group">
                  <label>รายละเอียด / ขอบเขตงาน</label>
                  <input
                    type="text"
                    placeholder="เช่น ดูแลบำรุงรักษาระบบสายส่งและจำหน่ายไฟฟ้า"
                    value={deptFormData.description}
                    onChange={(e) => setDeptFormData({ ...deptFormData, description: e.target.value })}
                  />
                </div>
              </div>
              <div className="superadmin-modal-footer">
                <button type="button" className="btn-secondary" onClick={() => setShowAddDeptModal(false)}>
                  ยกเลิก
                </button>
                <button type="submit" className="superadmin-btn-primary" disabled={modalLoading}>
                  {modalLoading ? 'กำลังบันทึก...' : 'บันทึกแผนก'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= MODAL: EDIT DEPARTMENT ================= */}
      {showEditDeptModal && selectedDept && (
        <div className="superadmin-modal-overlay" onClick={() => setShowEditDeptModal(false)}>
          <div className="superadmin-modal" onClick={(e) => e.stopPropagation()}>
            <div className="superadmin-modal-header">
              <h3>
                <UserIcon name="Pencil" size={18} />
                <span>แก้ไขแผนก: {selectedDept.name}</span>
              </h3>
              <button className="superadmin-modal-close" onClick={() => setShowEditDeptModal(false)}>×</button>
            </div>
            <form onSubmit={handleEditDept}>
              <div className="superadmin-modal-body">
                {modalError && (
                  <div style={{ padding: '8px 12px', background: '#fee2e2', color: '#b91c1c', borderRadius: 6, fontSize: '0.85rem' }}>
                    {modalError}
                  </div>
                )}
                <div className="superadmin-form-group">
                  <label>ชื่อแผนก (Department Name) *</label>
                  <input
                    type="text"
                    required
                    value={deptFormData.name}
                    onChange={(e) => setDeptFormData({ ...deptFormData, name: e.target.value })}
                  />
                </div>
                <div className="superadmin-form-group">
                  <label>รายละเอียด / ขอบเขตงาน</label>
                  <input
                    type="text"
                    value={deptFormData.description}
                    onChange={(e) => setDeptFormData({ ...deptFormData, description: e.target.value })}
                  />
                </div>
              </div>
              <div className="superadmin-modal-footer">
                <button type="button" className="btn-secondary" onClick={() => setShowEditDeptModal(false)}>
                  ยกเลิก
                </button>
                <button type="submit" className="superadmin-btn-primary" disabled={modalLoading}>
                  {modalLoading ? 'กำลังบันทึก...' : 'บันทึกการแก้ไข'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </AppShell>
  )
}
