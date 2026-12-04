import UiButton from '@/components/ui/Button'
import { Modal } from 'antd'
import UserIcon from '@/components/ui/UserIcon'
import './AdminFormModal.css'

/**
 * Modal for adding or editing an organization department.
 */
export default function DepartmentFormModal({
  open,
  mode = 'add',
  departmentName = '',
  formData,
  onChange,
  onSubmit,
  onCancel,
  loading = false,
  error = null,
}) {
  const isEdit = mode === 'edit'
  const titleText = isEdit ? `แก้ไขแผนก: ${departmentName}` : 'เพิ่มแผนกใหม่'
  const submitLabel = isEdit ? 'บันทึกการแก้ไข' : 'บันทึกแผนก'

  return (
    <Modal
      className="admin-form-modal"
      open={open}
      centered
      width={480}
      footer={null}
      onCancel={() => {
        if (!loading) onCancel()
      }}
      title={
        <span className="admin-form-modal-title">
          <UserIcon name={isEdit ? 'Pencil' : 'buildingComplex'} size={18} />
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

          <div className="admin-form-group">
            <label htmlFor="dept-name-input">ชื่อแผนก (Department Name) *</label>
            <input
              id="dept-name-input"
              type="text"
              required
              minLength={2}
              maxLength={100}
              placeholder="เช่น แผนกปฏิบัติการและบำรุงรักษา"
              value={formData.name}
              onChange={(e) => onChange({ ...formData, name: e.target.value })}
            />
          </div>

          <div className="admin-form-group">
            <label htmlFor="dept-desc-input">รายละเอียด / ขอบเขตงาน</label>
            <textarea
              id="dept-desc-input"
              rows={3}
              placeholder="เช่น ดูแลบำรุงรักษาระบบสายส่งและจำหน่ายไฟฟ้า"
              value={formData.description}
              onChange={(e) => onChange({ ...formData, description: e.target.value })}
            />
          </div>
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
