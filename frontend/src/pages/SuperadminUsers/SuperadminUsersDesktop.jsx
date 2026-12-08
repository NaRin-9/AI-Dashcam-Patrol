import { Dropdown } from 'antd'
import { EllipsisVertical } from 'lucide-react'
import UiButton from '@/components/ui/Button'
import DataTable from '@/components/ui/DataTable'
import UserIcon from '@/components/ui/UserIcon'

export default function SuperadminUsersDesktop({ users, departments, currentUserId, onDepartmentChange, onRoleChange, onEdit, onDelete }) {
  const columns = [
    {
      title: 'ผู้ใช้งาน (User)',
      key: 'username',
      render: (_, user) => (
        <div className="user-cell">
          <div className="user-avatar-sm">{user.username.charAt(0).toUpperCase()}</div>
          <div className="user-meta">
            <strong>{user.username} {user.id === currentUserId && <small className="sa-self-tag">(คุณ)</small>}</strong>
            <span>ID: {user.id.slice(0, 8)}...</span>
          </div>
        </div>
      ),
    },
    { title: 'ชื่อ - นามสกุล', key: 'fullName', render: (_, user) => <strong>{[user.firstName, user.lastName].filter(Boolean).join(' ') || '-'}</strong> },
    {
      title: 'แผนก (Department)',
      key: 'department',
      render: (_, user) => <div className="sa-dept-select-wrap">
        <span className={`sa-dept-select-icon ${user.departmentId ? 'has-dept' : ''}`}><UserIcon name="buildingComplex" size={14} /></span>
        <select aria-label={`แผนกของ ${user.username}`} className={`sa-table-select sa-dept-select ${user.departmentId ? 'has-dept' : ''}`} value={user.departmentId || ''} onChange={(event) => onDepartmentChange(user.id, event.target.value)}>
          <option value="">-- ไม่ระบุแผนก --</option>
          {departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}
        </select>
      </div>,
    },
    { title: 'อีเมล', dataIndex: 'email', key: 'email', className: 'sa-cell-email' },
    {
      title: 'บทบาท (Role)',
      key: 'role',
      render: (_, user) => {
        const roleClass = user.role === 'superadmin' ? 'is-superadmin' : user.role === 'admin' ? 'is-admin' : 'is-user'
        return <select aria-label={`บทบาทของ ${user.username}`} className={`sa-table-select sa-role-select ${roleClass}`} value={user.role === 'superadmin' ? 3 : user.role === 'admin' ? 2 : 1} onChange={(event) => onRoleChange(user.id, event.target.value)}>
          <option value={1}>User (ผู้ใช้ทั่วไป)</option><option value={2}>Admin (ผู้ดูแล)</option><option value={3}>Super Admin (ผู้ดูแลสูงสุด)</option>
        </select>
      },
    },
    { title: 'สถานะ', dataIndex: 'isActive', key: 'status', render: (active) => <span className={`sa-status-badge ${active ? 'is-active' : 'is-inactive'}`}>{active ? '● Active' : '○ Inactive'}</span> },
    {
      title: 'จัดการ', key: 'actions', align: 'center',
      render: (_, user) => <Dropdown trigger={['click']} placement="bottomRight" menu={{ items: [
        { key: 'edit', label: 'แก้ไข', icon: <UserIcon name="Pencil" size={14} /> },
        { key: 'delete', label: 'ลบ', icon: <UserIcon name="Trash" size={14} />, danger: true },
      ], onClick: ({ key }) => key === 'edit' ? onEdit(user) : onDelete(user) }}>
        <UiButton unstyled type="button" className="sa-action-menu-btn" aria-label={`จัดการผู้ใช้ ${user.username}`} aria-haspopup="menu" title="จัดการ"><EllipsisVertical size={18} aria-hidden="true" /></UiButton>
      </Dropdown>,
    },
  ]

  return (
    <div className="superadmin-table-wrap">
      <DataTable className="superadmin-table" columns={columns} dataSource={users} rowKey="id" locale={{ emptyText: 'ไม่พบผู้ใช้งานที่ตรงกับเงื่อนไข' }} />
    </div>
  )
}
