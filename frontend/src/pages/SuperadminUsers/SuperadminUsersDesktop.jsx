import UiButton from '@/components/ui/Button'
import { Dropdown } from 'antd'
import { EllipsisVertical } from 'lucide-react'
import UserIcon from '@/components/ui/UserIcon'

/**
 * Desktop and tablet (>= 768px) table presentation for user management.
 */
export default function SuperadminUsersDesktop({
  users,
  departments,
  currentUserId,
  onDepartmentChange,
  onRoleChange,
  onEdit,
  onDelete,
}) {
  if (!users.length) {
    return (
      <p className="sa-users-empty" role="status">
        ไม่พบผู้ใช้งานที่ตรงกับเงื่อนไข
      </p>
    )
  }

  return (
    <div className="superadmin-table-wrap">
      <table className="superadmin-table">
        <thead>
          <tr>
            <th>ผู้ใช้งาน (User)</th>
            <th>ชื่อ - นามสกุล</th>
            <th>แผนก (Department)</th>
            <th>อีเมล</th>
            <th>บทบาท (Role)</th>
            <th>สถานะ</th>
            <th className="sa-col-center">จัดการ</th>
          </tr>
        </thead>
        <tbody>
          {users.map((u) => {
            const isSelf = u.id === currentUserId
            const roleClass =
              u.role === 'superadmin' ? 'is-superadmin' : u.role === 'admin' ? 'is-admin' : 'is-user'

            return (
              <tr key={u.id}>
                <td>
                  <div className="user-cell">
                    <div className="user-avatar-sm">
                      {u.username.charAt(0).toUpperCase()}
                    </div>
                    <div className="user-meta">
                      <strong>
                        {u.username}{' '}
                        {isSelf && <small className="sa-self-tag">(คุณ)</small>}
                      </strong>
                      <span>ID: {u.id.slice(0, 8)}...</span>
                    </div>
                  </div>
                </td>
                <td>
                  <strong>
                    {u.firstName || u.lastName
                      ? `${u.firstName || ''} ${u.lastName || ''}`.trim()
                      : '-'}
                  </strong>
                </td>
                <td>
                  <div className="sa-dept-select-wrap">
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
                </td>
                <td className="sa-cell-email">{u.email}</td>
                <td>
                  <select
                    aria-label={`บทบาทของ ${u.username}`}
                    className={`sa-table-select sa-role-select ${roleClass}`}
                    value={u.role === 'superadmin' ? 3 : u.role === 'admin' ? 2 : 1}
                    onChange={(e) => onRoleChange(u.id, e.target.value)}
                  >
                    <option value={1}>User (ผู้ใช้ทั่วไป)</option>
                    <option value={2}>Admin (ผู้ดูแล)</option>
                    <option value={3}>Super Admin (ผู้ดูแลสูงสุด)</option>
                  </select>
                </td>
                <td>
                  <span className={`sa-status-badge ${u.isActive ? 'is-active' : 'is-inactive'}`}>
                    {u.isActive ? '● Active' : '○ Inactive'}
                  </span>
                </td>
                <td className="sa-col-center">
                  <Dropdown
                    trigger={['click']}
                    placement="bottomRight"
                    menu={{
                      items: [
                        {
                          key: 'edit',
                          label: 'แก้ไข',
                          icon: <UserIcon name="Pencil" size={14} />,
                        },
                        {
                          key: 'delete',
                          label: 'ลบ',
                          icon: <UserIcon name="Trash" size={14} />,
                          danger: true,
                        },
                      ],
                      onClick: ({ key }) => {
                        if (key === 'edit') {
                          onEdit(u)
                        } else if (key === 'delete') {
                          onDelete(u)
                        }
                      },
                    }}
                  >
                    <UiButton unstyled
                      type="button"
                      className="sa-action-menu-btn"
                      aria-label={`จัดการผู้ใช้ ${u.username}`}
                      aria-haspopup="menu"
                      title="จัดการ"
                    >
                      <EllipsisVertical size={18} aria-hidden="true" />
                    </UiButton>
                  </Dropdown>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
