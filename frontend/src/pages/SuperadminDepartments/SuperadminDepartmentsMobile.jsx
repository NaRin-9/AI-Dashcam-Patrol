import { useState } from 'react'
import { Collapse } from 'antd'
import UiButton from '@/components/ui/Button'
import UserIcon from '@/components/ui/UserIcon'

/**
 * Mobile (< 768px) compact expandable accordion list for department management.
 */
export default function SuperadminDepartmentsMobile({
  departments,
  onEdit,
  onDelete,
}) {
  const [activeKey, setActiveKey] = useState([])

  if (!departments.length) {
    return (
      <p className="sa-depts-empty" role="status">
        ยังไม่มีข้อมูลแผนกในระบบ
      </p>
    )
  }

  const items = departments.map((dept) => ({
    key: dept.id,
    label: (
      <div className="sa-dept-mobile-row-header">
        <div className="sa-dept-mobile-avatar" aria-hidden="true">
          <UserIcon name="buildingComplex" size={16} />
        </div>
        <div className="sa-dept-mobile-identity">
          <strong className="sa-dept-mobile-name">{dept.name}</strong>
        </div>
        <div className="sa-dept-mobile-summary-meta">
          <span className="sa-dept-count">
            <UserIcon name="users" size={13} />
            <span>{dept.userCount || 0} คน</span>
          </span>
        </div>
      </div>
    ),
    children: (
      <div className="sa-dept-mobile-expanded">
        <dl className="sa-dept-mobile-details">
          <div className="sa-dept-mobile-detail-row">
            <dt>รหัส</dt>
            <dd className="sa-dept-mobile-id-value">#{dept.id}</dd>
          </div>
          <div className="sa-dept-mobile-detail-row">
            <dt>ชื่อแผนก</dt>
            <dd>{dept.name}</dd>
          </div>
          <div className="sa-dept-mobile-detail-row">
            <dt>รายละเอียด</dt>
            <dd className="sa-dept-desc">{dept.description || '-'}</dd>
          </div>
          <div className="sa-dept-mobile-detail-row">
            <dt>จำนวนสมาชิก</dt>
            <dd>
              <span className="sa-dept-count">
                <UserIcon name="users" size={14} />
                <span>{dept.userCount || 0} คน</span>
              </span>
            </dd>
          </div>
        </dl>

        <div className="sa-dept-mobile-actions">
          <UiButton
            unstyled
            type="button"
            className="sa-btn-edit"
            onClick={() => onEdit(dept)}
            title="แก้ไขแผนก"
          >
            <UserIcon name="Pencil" size={14} />
            <span>แก้ไข</span>
          </UiButton>
          <UiButton
            unstyled
            type="button"
            className="sa-btn-delete"
            onClick={() => onDelete(dept)}
            title="ลบแผนก"
          >
            <UserIcon name="Trash" size={14} />
            <span>ลบ</span>
          </UiButton>
        </div>
      </div>
    ),
  }))

  return (
    <Collapse
      accordion
      activeKey={activeKey}
      onChange={(keys) => setActiveKey(Array.isArray(keys) ? keys : keys ? [keys] : [])}
      expandIconPlacement="end"
      expandIcon={({ isActive }) => (
        <UserIcon
          name="chevronDown"
          size={16}
          className={`sa-dept-accordion-chevron ${isActive ? 'is-open' : ''}`}
        />
      )}
      className="sa-depts-accordion"
      items={items}
    />
  )
}
