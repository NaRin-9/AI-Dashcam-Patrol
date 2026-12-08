import { Space } from 'antd'
import UiButton from '@/components/ui/Button'
import DataTable from '@/components/ui/DataTable'
import UserIcon from '@/components/ui/UserIcon'

export default function SuperadminDepartmentsDesktop({ departments, onEdit, onDelete }) {
  const columns = [
    { title: 'รหัส', dataIndex: 'id', key: 'id', width: 90, render: (id) => <strong>#{id}</strong> },
    { title: 'ชื่อแผนก (Department Name)', dataIndex: 'name', key: 'name', render: (name) => <strong className="sa-dept-name">{name}</strong> },
    { title: 'รายละเอียด (Description)', dataIndex: 'description', key: 'description', render: (description) => <span className="sa-dept-desc">{description || '-'}</span> },
    { title: 'จำนวนสมาชิก', dataIndex: 'userCount', key: 'userCount', width: 150, align: 'center', render: (count) => <span className="sa-dept-count"><UserIcon name="users" size={14} /><span>{count || 0} คน</span></span> },
    {
      title: 'จัดการ', key: 'actions', width: 180, align: 'center',
      render: (_, department) => <Space className="sa-row-actions">
        <UiButton unstyled type="button" className="sa-btn-edit" onClick={() => onEdit(department)}><UserIcon name="Pencil" size={14} /><span>แก้ไข</span></UiButton>
        <UiButton unstyled type="button" className="sa-btn-delete" onClick={() => onDelete(department)}><UserIcon name="Trash" size={14} /><span>ลบ</span></UiButton>
      </Space>,
    },
  ]

  return (
    <div className="superadmin-table-wrap superadmin-departments-data-table">
      <DataTable className="superadmin-table" columns={columns} dataSource={departments} rowKey="id" locale={{ emptyText: 'ยังไม่มีข้อมูลแผนก' }} />
    </div>
  )
}
