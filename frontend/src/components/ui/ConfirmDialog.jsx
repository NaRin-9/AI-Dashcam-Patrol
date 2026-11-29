import { ExclamationCircleFilled } from '@ant-design/icons'
import { message, Modal } from 'antd'

export function showConfirm({
  title,
  content,
  onConfirm,
  okText = 'ยืนยัน',
  cancelText = 'ยกเลิก',
  errorMessage = 'ดำเนินการไม่สำเร็จ',
}) {
  return Modal.confirm({
    title,
    icon: <ExclamationCircleFilled />,
    content,
    okText,
    okType: 'danger',
    cancelText,
    onOk: async () => {
      try {
        await onConfirm()
      } catch (error) {
        message.error(error?.message || errorMessage)
        throw error
      }
    },
  })
}
