import { ExclamationCircleFilled } from '@ant-design/icons'
import { message, Modal } from 'antd'

export function showConfirm({
  title,
  content,
  onConfirm,
  okText = 'ยืนยัน',
  okType = 'danger',
  cancelText = 'ยกเลิก',
  errorMessage = 'ดำเนินการไม่สำเร็จ',
  onCancel,
}) {
  return Modal.confirm({
    title,
    icon: <ExclamationCircleFilled />,
    content,
    okText,
    okType,
    cancelText,
    onCancel,
    onOk: async () => {
      try {
        await onConfirm()
      } catch (error) {
        message.error(error?.message || errorMessage)
      }
    },
  })
}
