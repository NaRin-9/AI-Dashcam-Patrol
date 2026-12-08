import { Table } from 'antd'

export default function DataTable({ columns, dataSource, rowKey = 'id', loading = false, locale, ...props }) {
  return (
    <Table
      columns={columns}
      dataSource={dataSource}
      rowKey={rowKey}
      loading={loading}
      locale={{ emptyText: 'ไม่มีข้อมูล', ...locale }}
      pagination={false}
      scroll={{ x: 'max-content' }}
      {...props}
    />
  )
}
