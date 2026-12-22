import UiButton from '@/components/ui/Button'
import { Modal } from 'antd'
import UserIcon from '@/components/ui/UserIcon'
import { Eye, EyeOff } from 'lucide-react'
import { useState } from 'react'
import './AdminFormModal.css'

/**
 * Modal for adding or editing a system user account.
 */
export default function UserFormModal({
  open,
  mode = 'add',
  username = '',
  formData,
  departments = [],
  onChange,
  onSubmit,
  onCancel,
  loading = false,
  error = null,
}) {
  const [showPassword, setShowPassword] = useState(false)
  const isEdit = mode === 'edit'
  const titleText = isEdit ? `แก้ไขข้อมูล: ${username}` : 'เพิ่มผู้ใช้งานใหม่'
  const submitLabel = isEdit ? 'บันทึกการแก้ไข' : 'บันทึกผู้ใช้'

  return (
    <Modal
      className="admin-form-modal"
      open={open}
      centered
      width={540}
      footer={null}
      onCancel={() => {
        if (!loading) onCancel()
      }}
      title={
        <span className="admin-form-modal-title">
          <UserIcon name={isEdit ? 'Pencil' : 'users'} size={18} />
          <span>{titleText}</span>
        </span>
      }
    >
      <form onSubmit={onSubmit}>
        <div className="admin-form-modal-body">
          {error && (
            <div className="admin-form-modal-error" role="alert">
              {error}
            </div>
          )}

          <div className="admin-form-grid">
            <div className="admin-form-group">
              <label htmlFor="user-first-name">ชื่อจริง (First Name)</label>
              <input
                id="user-first-name"
                type="text"
                placeholder="เช่น สมชาย"
                value={formData.firstName}
                onChange={(e) => onChange({ ...formData, firstName: e.target.value })}
              />
            </div>
            <div className="admin-form-group">
              <label htmlFor="user-last-name">นามสกุล (Last Name)</label>
              <input
                id="user-last-name"
                type="text"
                placeholder="เช่น สว่างดี"
                value={formData.lastName}
                onChange={(e) => onChange({ ...formData, lastName: e.target.value })}
              />
            </div>
          </div>

          <div className="admin-form-group">
            <label htmlFor="user-department">แผนก (Department)</label>
            <select
              id="user-department"
              value={formData.departmentId}
              onChange={(e) => onChange({ ...formData, departmentId: e.target.value })}
            >
              <option value="">-- ไม่ระบุแผนก --</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>
          </div>

          <div className="admin-form-group">
            <label htmlFor="user-username">ชื่อผู้ใช้งาน (Username) *</label>
            <input
              id="user-username"
              type="text"
              required
              minLength={3}
              maxLength={100}
              placeholder="เช่น somchai_pea"
              value={formData.username}
              onChange={(e) => onChange({ ...formData, username: e.target.value })}
            />
          </div>

          <div className="admin-form-group">
            <label htmlFor="user-email">อีเมล (Email) *</label>
            <input
              id="user-email"
              type="email"
              required
              placeholder="เช่น somchai@pea.co.th"
              value={formData.email}
              onChange={(e) => onChange({ ...formData, email: e.target.value })}
            />
          </div>

          {!isEdit && (
            <div className="admin-form-group">
              <label htmlFor="user-password">รหัสผ่าน (Password) * (อย่างน้อย 8 ตัวอักษร)</label>
              <div className="admin-password-field">
                <input
                  id="user-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  maxLength={72}
                  placeholder="กำหนดรหัสผ่าน"
                  value={formData.password}
                  onChange={(e) => onChange({ ...formData, password: e.target.value })}
                />
                <button type="button" className="admin-password-toggle"
                  aria-label={showPassword ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}
                  aria-pressed={showPassword}
                  onClick={() => setShowPassword((visible) => !visible)}>
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>
          )}

          <div className="admin-form-group">
            <label htmlFor="user-role">บทบาท (Role) *</label>
            <select
              id="user-role"
              value={formData.roleId}
              onChange={(e) => onChange({ ...formData, roleId: Number(e.target.value) })}
            >
              <option value={1}>User (ผู้ใช้งานทั่วไป)</option>
              <option value={2}>Admin (ผู้ดูแลระบบ)</option>
              <option value={3}>Super Admin (ผู้ดูแลระบบสูงสุด)</option>
            </select>
          </div>

          {isEdit && (
            <div className="admin-form-checkbox">
              <input
                id="user-is-active"
                type="checkbox"
                checked={formData.isActive}
                onChange={(e) => onChange({ ...formData, isActive: e.target.checked })}
              />
              <label htmlFor="user-is-active">เปิดใช้งานบัญชีนี้ (Active)</label>
            </div>
          )}
        </div>

        <div className="admin-form-footer">
          <UiButton unstyled
            type="button"
            className="admin-btn-secondary"
            disabled={loading}
            onClick={onCancel}
          >
            ยกเลิก
          </UiButton>
          <UiButton unstyled type="submit" className="admin-btn-primary" disabled={loading}>
            {loading ? 'กำลังบันทึก...' : submitLabel}
          </UiButton>
        </div>
      </form>
    </Modal>
  )
}
