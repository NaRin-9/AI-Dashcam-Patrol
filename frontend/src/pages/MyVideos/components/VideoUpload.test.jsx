// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import VideoUpload from './VideoUpload'
import { apiGet, uploadVideo } from '@/services/api'

vi.mock('@/services/api', () => ({ uploadVideo: vi.fn(), apiGet: vi.fn() }))
vi.mock('./UploadProgress', () => ({
  default: ({ percent, label }) => <div role="progressbar" aria-label={label} aria-valuenow={percent} />,
}))

const header = new Uint8Array([0, 0, 0, 20, 102, 116, 121, 112, 105, 115, 111, 109, 0, 0, 0, 0, 105, 115, 111, 109])
const file = (name, content = header, lastModified = 1) =>
  new File([content], name, { type: name.endsWith('.mov') ? 'video/quicktime' : 'video/mp4', lastModified })

function deferred() {
  let resolve
  let reject
  const promise = new Promise((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}

async function setup(onUploaded = vi.fn(), userId) {
  const user = userEvent.setup()
  render(<VideoUpload onUploaded={onUploaded} userId={userId} />)
  await user.click(screen.getByRole('button', { name: 'อัปโหลดวิดีโอ' }))
  return { user, onUploaded, input: screen.getByLabelText('เลือกไฟล์วิดีโอ') }
}

beforeEach(() => {
  vi.clearAllMocks()
  HTMLDialogElement.prototype.showModal = function () { this.open = true }
  HTMLDialogElement.prototype.close = function () {
    this.open = false
    this.dispatchEvent(new Event('close'))
  }
})
afterEach(() => cleanup())

describe('VideoUpload', () => {
  it('accepts MP4/MOV, rejects other files and empty files', async () => {
    const { user, input } = await setup()
    await user.upload(input, [file('a.mp4'), file('b.mov'), file('bad.txt'), file('empty.mp4', '')], { applyAccept: false })
    await screen.findByRole('button', { name: 'เริ่มอัปโหลด (2)' })
    expect(within(screen.getByRole('list', { name: 'ไฟล์วิดีโอ' })).getAllByRole('listitem')).toHaveLength(2)
    expect(screen.getByRole('alert').textContent).toContain('bad.txt')
    expect(screen.getByRole('alert').textContent).toContain('empty.mp4')
    expect(screen.getByRole('button', { name: 'เริ่มอัปโหลด (2)' })).toBeTruthy()
  })

  it('rejects videos larger than 1 GB before reading or uploading them', async () => {
    const { user, input } = await setup()
    const large = file('large.mp4')
    Object.defineProperty(large, 'size', { value: 1024 ** 3 + 1 })
    await user.upload(input, large)
    expect(await screen.findByRole('alert')).toHaveProperty('textContent', 'ไฟล์เกิน 1 GB: large.mp4')
    expect(uploadVideo).not.toHaveBeenCalled()
  })

  it('keeps only one copy of the same file', async () => {
    const { user, input } = await setup()
    await user.upload(input, file('same.mp4'))
    await screen.findByRole('button', { name: 'เริ่มอัปโหลด (1)' })
    await user.upload(input, file('same.mp4'))
    expect(await screen.findByRole('dialog', { name: 'ไฟล์วิดีโอซ้ำ' })).toBeTruthy()
    expect(within(screen.getByRole('list', { name: 'ไฟล์วิดีโอ' })).getAllByRole('listitem')).toHaveLength(1)
    expect(screen.getByRole('dialog', { name: 'ไฟล์วิดีโอซ้ำ' }).textContent).toContain('ไฟล์ซ้ำ: same.mp4')
    await user.click(within(screen.getByRole('dialog', { name: 'ไฟล์วิดีโอซ้ำ' })).getByRole('button', { name: 'ตกลง' }))
    expect(screen.queryByRole('dialog', { name: 'ไฟล์วิดีโอซ้ำ' })).toBeNull()
  })

  it('rejects renamed non-video files even with MP4 or MOV extensions', async () => {
    const { user, input } = await setup()
    await user.upload(input, [file('fake.mp4', 'plain text contents'), file('fake.mov', 'another text file')])
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('fake.mp4'))
    expect(screen.getByRole('alert').textContent).toContain('fake.mov')
    expect(screen.queryByRole('list', { name: 'ไฟล์วิดีโอ' })).toBeNull()
    expect(uploadVideo).not.toHaveBeenCalled()
  })

  it('accepts a legacy MOV container header supported by the server', async () => {
    const { user, input } = await setup()
    await user.upload(input, file('legacy.mov', new Uint8Array([0, 0, 0, 8, 109, 111, 111, 118])))
    expect(await screen.findByRole('button', { name: 'เริ่มอัปโหลด (1)' })).toBeTruthy()
  })

  it('uploads sequentially, updates progress and refreshes after success', async () => {
    const first = deferred()
    const second = deferred()
    uploadVideo.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
    const { user, input, onUploaded } = await setup()
    await user.upload(input, [file('first.mp4'), file('second.mov')])
    await screen.findByRole('button', { name: 'เริ่มอัปโหลด (2)' })
    await user.click(screen.getByRole('button', { name: 'เริ่มอัปโหลด (2)' }))
    expect(uploadVideo).toHaveBeenCalledTimes(1)
    expect(uploadVideo.mock.calls[0][0].name).toBe('first.mp4')
    expect(screen.getByText('รอคิวอัปโหลด')).toBeTruthy()
    uploadVideo.mock.calls[0][1](45)
    await waitFor(() => expect(screen.getByRole('progressbar', { name: 'ความคืบหน้า first.mp4' }).getAttribute('aria-valuenow')).toBe('45'))
    uploadVideo.mock.calls[0][1](100)
    expect(await screen.findByText(/ส่งไฟล์ครบแล้ว · กำลังรอเซิร์ฟเวอร์ยืนยัน/)).toBeTruthy()
    expect(screen.queryByText('อัปโหลดแล้ว · รอประมวลผล')).toBeNull()
    first.resolve({ id: 1 })
    await waitFor(() => expect(uploadVideo).toHaveBeenCalledTimes(2))
    expect(uploadVideo.mock.calls[1][0].name).toBe('second.mov')
    second.resolve({ id: 2 })
    await waitFor(() => expect(onUploaded).toHaveBeenCalledTimes(1))
    expect(screen.getAllByText('อัปโหลดแล้ว · รอประมวลผล')).toHaveLength(2)
  })

  it('retries one failed file without retrying a successful file', async () => {
    uploadVideo.mockRejectedValueOnce(new Error('network')).mockResolvedValueOnce({ id: 1 })
    const { user, input } = await setup()
    await user.upload(input, file('retry.mp4'))
    await screen.findByRole('button', { name: 'เริ่มอัปโหลด (1)' })
    await user.click(screen.getByRole('button', { name: 'เริ่มอัปโหลด (1)' }))
    await user.click(await screen.findByRole('button', { name: 'ลองอีกครั้ง' }))
    await waitFor(() => expect(uploadVideo).toHaveBeenCalledTimes(2))
    expect(await screen.findByText('อัปโหลดแล้ว · รอประมวลผล')).toBeTruthy()
  })

  it('shows the existing video link without offering another retry', async () => {
    uploadVideo.mockRejectedValueOnce(Object.assign(new Error('วิดีโอนี้เคยอัปโหลดแล้ว'), { status: 409, body: { videoId: 'old-1' } }))
    const { user, input } = await setup()
    await user.upload(input, file('existing.mp4'))
    await user.click(await screen.findByRole('button', { name: 'เริ่มอัปโหลด (1)' }))
    const modal = await screen.findByRole('dialog', { name: 'ไฟล์วิดีโอซ้ำ' })
    expect(modal.textContent).toContain('existing.mp4: วิดีโอนี้เคยอัปโหลดแล้ว')
    expect(within(modal).getByRole('link', { name: 'เปิดวิดีโอในรายการ' }).getAttribute('href')).toBe('/my-videos?video=old-1')
    expect(await screen.findByText('วิดีโอนี้อยู่ในรายการแล้ว')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'ลองอีกครั้ง' })).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(uploadVideo).toHaveBeenCalledTimes(1)
  })

  it('checks the latest list after timeout and links to a possible saved upload', async () => {
    uploadVideo.mockRejectedValueOnce(Object.assign(new Error('timeout'), { code: 'UPLOAD_IDLE_TIMEOUT' }))
    apiGet.mockResolvedValueOnce({ videos: [{ id: 'video-1', name: 'uncertain.mp4', sizeBytes: header.length, uploadedBy: 'user-1' }] })
    const { user, input } = await setup(vi.fn(), 'user-1')
    await user.upload(input, file('uncertain.mp4'))
    await user.click(await screen.findByRole('button', { name: 'เริ่มอัปโหลด (1)' }))
    const modal = await screen.findByRole('dialog', { name: 'ตรวจสอบผลการอัปโหลด' })
    expect(apiGet).toHaveBeenCalledWith('/videos')
    expect(within(modal).getByRole('link', { name: 'เปิดวิดีโอในรายการ' }).getAttribute('href')).toBe('/my-videos?video=video-1')
    expect(await screen.findByText(/อาจอัปโหลดสำเร็จแล้ว/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'ตรวจสอบแล้ว ลองอีกครั้ง' })).toBeTruthy()
  })

  it('does not treat another uploader’s same-named video as a completed upload', async () => {
    uploadVideo.mockRejectedValueOnce(Object.assign(new Error('timeout'), { code: 'UPLOAD_IDLE_TIMEOUT' }))
    apiGet.mockResolvedValueOnce({ videos: [{ id: 'other-video', name: 'uncertain.mp4', sizeBytes: header.length, uploadedBy: 'other-user' }] })
    const { user, input } = await setup(vi.fn(), 'user-1')
    await user.upload(input, file('uncertain.mp4'))
    await user.click(await screen.findByRole('button', { name: 'เริ่มอัปโหลด (1)' }))
    expect(await screen.findByText(/ไม่สามารถยืนยันผลการอัปโหลดได้/)).toBeTruthy()
    expect(screen.queryByRole('dialog', { name: 'ตรวจสอบผลการอัปโหลด' })).toBeNull()
    expect(screen.getByRole('button', { name: 'ลองอีกครั้ง' })).toBeTruthy()
  })

  it('retries all failed files after a failed queue', async () => {
    uploadVideo.mockRejectedValueOnce(new Error('first failed')).mockRejectedValueOnce(new Error('second failed'))
      .mockResolvedValueOnce({ id: 1 }).mockResolvedValueOnce({ id: 2 })
    const { user, input } = await setup()
    await user.upload(input, [file('one.mp4'), file('two.mov')])
    await screen.findByRole('button', { name: 'เริ่มอัปโหลด (2)' })
    await user.click(screen.getByRole('button', { name: 'เริ่มอัปโหลด (2)' }))
    await user.click(await screen.findByRole('button', { name: 'ลองอัปโหลดทั้งหมดอีกครั้ง' }))
    await waitFor(() => expect(uploadVideo).toHaveBeenCalledTimes(4))
    expect(await screen.findAllByText('อัปโหลดแล้ว · รอประมวลผล')).toHaveLength(2)
  })

  it('aborts the active upload and removes its row', async () => {
    let signal
    uploadVideo.mockImplementation((_, __, options) => {
      signal = options.signal
      return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }))
    })
    const { user, input } = await setup()
    await user.upload(input, file('cancel.mp4'))
    await screen.findByRole('button', { name: 'เริ่มอัปโหลด (1)' })
    await user.click(screen.getByRole('button', { name: 'เริ่มอัปโหลด (1)' }))
    expect(signal.aborted).toBe(false)
    await user.click(screen.getByRole('button', { name: 'ยกเลิกอัปโหลด cancel.mp4' }))
    const modal = screen.getByRole('dialog', { name: 'ยกเลิกอัปโหลดไฟล์นี้?' })
    expect(signal.aborted).toBe(false)
    await user.click(within(modal).getByRole('button', { name: 'ตกลง' }))
    await waitFor(() => expect(signal.aborted).toBe(true))
    expect(screen.queryByRole('list', { name: 'ไฟล์วิดีโอ' })).toBeNull()
  })

  it('confirms before closing with unsaved files and keeps them if dismissed', async () => {
    const { user, input } = await setup()
    await user.upload(input, file('pending.mp4'))
    await user.click(await screen.findByRole('button', { name: 'ยกเลิก' }))
    const modal = screen.getByRole('dialog', { name: 'ยกเลิกการอัปโหลด?' })
    expect(modal.textContent).toContain('ยังมีวิดีโอที่ไม่ได้อัปโหลด')
    await user.click(within(modal).getByRole('button', { name: 'ยกเลิก' }))
    expect(screen.getByRole('list', { name: 'ไฟล์วิดีโอ' })).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'ยกเลิก' }))
    await user.click(within(screen.getByRole('dialog', { name: 'ยกเลิกการอัปโหลด?' })).getByRole('button', { name: 'ตกลง' }))
    expect(screen.queryByRole('list', { name: 'ไฟล์วิดีโอ' })).toBeNull()
  })
})
