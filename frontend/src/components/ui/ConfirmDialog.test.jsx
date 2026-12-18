// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { Modal, message } from 'antd'
import { showConfirm } from './ConfirmDialog'

vi.mock('antd', () => ({ Modal: { confirm: vi.fn() }, message: { error: vi.fn() } }))
afterEach(() => vi.clearAllMocks())

it('passes defaults and callbacks to the confirmation dialog', async () => {
  const onConfirm = vi.fn().mockResolvedValue(undefined)
  const onCancel = vi.fn()
  showConfirm({ title: 'Remove?', content: 'Item', onConfirm, onCancel })
  const options = Modal.confirm.mock.calls[0][0]
  expect(options).toMatchObject({ title: 'Remove?', content: 'Item', okText: 'ยืนยัน', okType: 'danger', cancelText: 'ยกเลิก', onCancel })
  await options.onOk()
  expect(onConfirm).toHaveBeenCalledOnce()
})

it('shows an error when confirmation fails', async () => {
  showConfirm({ title: 'Remove?', onConfirm: vi.fn().mockRejectedValue(new Error('No access')) })
  await Modal.confirm.mock.calls[0][0].onOk()
  expect(message.error).toHaveBeenCalledWith('No access')
})
