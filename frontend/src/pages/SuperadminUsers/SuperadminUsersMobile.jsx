import UiButton from '@/components/ui/Button'
import { useState } from 'react'
import { Collapse } from 'antd'
import UserIcon from '@/components/ui/UserIcon'

const roleLabels = {
  user: 'User',
  admin: 'Admin',
  superadmin: 'Super Admin',
}

/**
 * Mobile (< 768px) compact expandable accordion list for user management.
 */
export default function SuperadminUsersMobile({
  users,
  departments,
  currentUserId,
  onDepartmentChange,
  onRoleChange,
  onEdit,
  onDelete,
}) {
  const [activeKey, setActiveKey] = useState([])

  if (!users.length) {
    return (
      <p className="sa-users-empty" role="status">
        ไม่พบผู้ใช้งานที่ตรงกับเงื่อนไข
      </p>
    )
  }

  const items = users.map((u) => {
    const isSelf = u.id === currentUserId
    const roleClass =
      u.role === 'superadmin' ? 'is-superadmin' : u.role === 'admin' ? 'is-admin' : 'is-user'
    const fullName =
      u.firstName || u.lastName ? `${u.firstName || ''} ${u.lastName || ''}`.trim() : '-'
    const roleId = u.role === 'superadmin' ? 3 : u.role === 'admin' ? 2 : 1

    return {
      key: u.id,
      label: (
        <div className="sa-mobile-row-header">
          <div className="user-avatar-sm sa-mobile-avatar" aria-hidden="true">
            {u.username.charAt(0).toUpperCase()}
          </div>
          <div className="sa-mobile-identity">
            <div className="sa-mobile-username-line">
              <strong className="sa-mobile-username">{u.username}</strong>
              {isSelf && <small className="sa-self-tag">(คุณ)</small>}
            </div>
            <span className="sa-mobile-fullname">{fullName}</span>
          </div>
          <div className="sa-mobile-summary-meta">
            <span className={`sa-mobile-role-badge ${roleClass}`}>
              {roleLabels[u.role] || u.role}
            </span>
            <span
              className={`sa-mobile-status-dot ${u.isActive ? 'is-active' : 'is-inactive'}`}
              title={u.isActive ? 'Active' : 'Inactive'}
              aria-label={u.isActive ? 'สถานะ Active' : 'สถานะ Inactive'}
            />
          </div>
        </div>
      ),
      children: (
        <div className="sa-mobile-expanded">
          <dl className="sa-mobile-details">
            <div className="sa-mobile-detail-row">
              <dt>User ID</dt>
              <dd className="sa-mobile-id-value">{u.id}</dd>
            </div>
            <div className="sa-mobile-detail-row">
              <dt>Email</dt>
              <dd className="sa-cell-email">{u.email}</dd>
            </div>
            <div className="sa-mobile-detail-row sa-mobile-detail-control">
              <dt>Department</dt>
              <dd>
                <div className="sa-dept-select-wrap sa-mobile-select-wrap">
                  <span className={`sa-dept-select-icon ${u.departmentId ? 'has-dept' : ''}`}>
                    <UserIcon name="buildingComplex" size={14} />
                  </span>
                  <select
                    aria-label={`แผนกของ ${u.username}`}
                    className={`sa-table-select sa-dept-select ${u.departmentId ? 'has-dept' : ''}`}
                    value={u.departmentId || ''}
                    onChange={(e) => onDepartmentChange(u.id, e.target.value)}
                  >
                    <option value="">-- ไม่ระบุแผนก --</option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
              </dd>
            </div>
            <div className="sa-mobile-detail-row sa-mobile-detail-control">
              <dt>Role</dt>
              <dd>
                <select
                  aria-label={`บทบาทของ ${u.username}`}
                  className={`sa-table-select sa-role-select sa-mobile-role-select ${roleClass}`}
                  value={roleId}
                  onChange={(e) => onRoleChange(u.id, e.target.value)}
                >
                  <option value={1}>User (ผู้ใช้ทั่วไป)</option>
                  <option value={2}>Admin (ผู้ดูแล)</option>
                  <option value={3}>Super Admin (ผู้ดูแลสูงสุด)</option>
                </select>
              </dd>
            </div>
            <div className="sa-mobile-detail-row">
              <dt>Status</dt>
              <dd>
                <span className={`sa-status-badge ${u.isActive ? 'is-active' : 'is-inactive'}`}>
                  {u.isActive ? '● Active' : '○ Inactive'}
                </span>
              </dd>
            </div>
          </dl>

          <div className="sa-mobile-actions">
            <UiButton unstyled
              type="button"
              className="sa-btn-edit"
              onClick={() => onEdit(u)}
              title="แก้ไขข้อมูล"
            >
              <UserIcon name="Pencil" size={14} />
              <span>แก้ไข</span>
            </UiButton>
            <UiButton unstyled
              type="button"
              className="sa-btn-delete"
              onClick={() => onDelete(u)}
              title="ลบผู้ใช้"
            >
              <UserIcon name="Trash" size={14} />
              <span>ลบ</span>
            </UiButton>
          </div>
        </div>
      ),
    }
  })

  return (
    <Collapse
      accordion
      activeKey={activeKey}
      onChange={(keys) => setActiveKey(Array.isArray(keys) ? keys : keys ? [keys] : [])}
      expandIconPosition="end"
      expandIcon={({ isActive }) => (
        <UserIcon
          name="chevronDown"
          size={16}
          className={`sa-accordion-chevron ${isActive ? 'is-open' : ''}`}
        />
      )}
      className="sa-users-accordion"
      items={items}
    />
  )
}
