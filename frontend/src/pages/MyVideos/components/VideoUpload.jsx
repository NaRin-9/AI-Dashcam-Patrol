import UiButton from '@/components/ui/Button'
import { useRef, useState } from 'react'
import { Trash, Plus, XCircle, FileUp } from 'lucide-react'
import { uploadVideo } from '@/services/api'
import UploadProgress from './UploadProgress'
import './video-upload.css'

const formatSize = new Intl.NumberFormat('th-TH', { maximumFractionDigits: 1 })

export default function VideoUpload({ onUploaded }) {
  const dialog = useRef(null)
  const removeDialog = useRef(null)
  const nextId = useRef(0)
  const queue = useRef([])
  const activeUpload = useRef(null)
  const running = useRef(false)
  const [items, setItems] = useState([])
  const [uploading, setUploading] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [notice, setNotice] = useState('')
  const [fileToRemove, setFileToRemove] = useState(null)
  const ready = items.filter((item) => item.status === 'ready')
  const failed = items.filter((item) => item.status === 'failed')
  const savedCount = items.filter((item) => item.status === 'saved').length

  function addFiles(files) {
    const accepted = []
    const rejected = []
    for (const file of files) {
      if (/\.(mp4|mov)$/i.test(file.name) && file.size > 0) {
        accepted.push({ id: nextId.current++, file, status: 'ready', progress: 0 })
      } else {
        rejected.push(file.name)
      }
    }
    setItems((current) => [...current, ...accepted])
    setNotice(rejected.length ? `เลือกไฟล์ไม่ได้: ${rejected.join(', ')}` : '')
  }

  function update(id, changes) {
    setItems((current) => current.map((item) => item.id === id ? { ...item, ...changes } : item))
  }

  function removeFile(id) {
    const active = activeUpload.current
    if (active?.id === id) {
      if (active.progress === 100) return
      active.controller.abort()
    } else {
      queue.current = queue.current.filter((item) => item.id !== id)
    }
    setItems((current) => current.filter((item) => item.id !== id))
  }

  function confirmRemove() {
    if (fileToRemove) removeFile(fileToRemove.id)
    removeDialog.current.close()
  }

  async function startUploads(files) {
    queue.current.push(...files)
    if (running.current || !queue.current.length) return

    running.current = true
    setUploading(true)
    let shouldRefresh = false
    try {
      while (queue.current.length > 0) {
        const { id, file } = queue.current.shift()
        const controller = new AbortController()
        const active = { id, controller, progress: 0 }
        activeUpload.current = active
        update(id, { status: 'uploading', progress: 0, error: '' })
        try {
          await uploadVideo(file, (progress) => {
            active.progress = progress
            update(id, { progress })
          }, { signal: controller.signal })
          update(id, { status: 'saved', progress: 100 })
          shouldRefresh = true
        } catch (error) {
          if (controller.signal.aborted) shouldRefresh = true
          else update(id, { status: 'failed', error: error.message })
        } finally {
          activeUpload.current = null
        }
      }
    } finally {
      running.current = false
      setUploading(false)
    }
    if (shouldRefresh) onUploaded?.()
  }

  function submit(event) {
    event.preventDefault()
    if (running.current || !ready.length) return
    setNotice('')
    startUploads(ready)
  }

  function retryFailed() {
    if (running.current || !failed.length) return
    setNotice('')
    setItems((current) => current.map((item) => item.status === 'failed'
      ? { ...item, status: 'ready', progress: 0, error: '' }
      : item))
    startUploads(failed)
  }

  function closeDialog() {
    if (!running.current) dialog.current.close()
  }

  return (
    <>
      <UiButton
        unstyled
        type="button"
        className="video-upload-trigger"
        onClick={() => dialog.current.showModal()}
      >
        <Plus size={18} aria-hidden="true" />
        อัปโหลดวิดีโอ
      </UiButton>
      <dialog
        ref={dialog}
        className="video-upload"
        aria-labelledby="video-upload-title"
        onCancel={(event) => {
          if (event.target === event.currentTarget && running.current) event.preventDefault()
        }}
        onClose={(event) => {
          if (event.target !== event.currentTarget) return
          setItems([])
          queue.current = []
          setNotice('')
          setDragging(false)
        }}
      >
        <form onSubmit={submit}>
          <div className="video-upload-heading">
            <h2 id="video-upload-title">อัปโหลดวิดีโอ</h2>
            <UiButton
              unstyled
              type="button"
              className="video-upload-close"
              aria-label="ปิด"
              disabled={uploading}
              onClick={closeDialog}
            >
              <XCircle size={24} strokeWidth={1.8} aria-hidden="true" />
            </UiButton>
          </div>
          <label
            className={dragging ? 'video-upload-drop is-dragging' : 'video-upload-drop'}
            onDragOver={(event) => { event.preventDefault(); setDragging(true) }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => {
              event.preventDefault()
              setDragging(false)
              addFiles(event.dataTransfer.files)
            }}
          >
            <input
              type="file"
              className="sr-only"
              accept=".mp4,.mov,video/mp4,video/quicktime"
              multiple
              aria-label="เลือกไฟล์วิดีโอ"
              onChange={(event) => {
                addFiles(event.currentTarget.files)
                event.currentTarget.value = ''
              }}
            />
            <FileUp size={42} strokeWidth={1.4} aria-hidden="true" />
            <span>ลากวิดีโอมาวาง หรือ <strong>{items.length ? 'เลือกวิดีโอเพิ่ม' : 'เลือกวิดีโอ'}</strong></span>
          </label>
          <p className="video-upload-hint">รองรับไฟล์ MP4 และ MOV</p>
          {notice && <p className="video-upload-error" role="alert">{notice}</p>}
          {items.length > 1 && <p className="video-upload-hint" role="status">อัปโหลดแล้ว {savedCount} จาก {items.length} ไฟล์</p>}
          {items.length > 0 && <ul className="video-upload-items" aria-label="ไฟล์วิดีโอ">
            {items.map(({ id, file, status, progress, error }) => (
              <li key={id}>
                <div className="video-upload-file">
                  <strong>{file.name}</strong>
                  <small>{formatSize.format(file.size / 1024 / 1024)} MB</small>
                  {status === 'ready' && <small>รออัปโหลด</small>}
                  {status === 'uploading' && progress === 100 && <small role="status">ส่งไฟล์ครบแล้ว กำลังรอเซิร์ฟเวอร์ยืนยัน</small>}
                </div>
                {status === 'saved' ? (
                  <small className="video-upload-success" role="status">อัปโหลดแล้ว · รอประมวลผล</small>
                ) : (
                  <UiButton unstyled
                    type="button"
                    className={status === 'uploading'
                      ? 'video-upload-retry video-upload-file-action'
                      : 'video-upload-retry video-upload-file-action is-remove'}
                    aria-label={`${status === 'uploading' ? 'ยกเลิกอัปโหลด' : 'เอาออกจากรายการ'} ${file.name}`}
                    disabled={status === 'uploading' && progress === 100}
                    onClick={() => {
                      if (status === 'uploading') {
                        removeFile(id)
                      } else {
                        setFileToRemove({ id, name: file.name })
                        removeDialog.current.showModal()
                      }
                    }}
                  >
                    {status === 'uploading' ? 'ยกเลิกอัปโหลด' : <Trash size={18} aria-hidden="true" />}
                  </UiButton>
                )}
                {status !== 'ready' && (
                  <div className="video-upload-progress">
                    <UploadProgress
                      percent={status === 'saved' ? 100 : progress}
                      status={status === 'failed' ? 'exception' : status === 'saved' ? 'success' : 'active'}
                      label={`ความคืบหน้า ${file.name}`}
                    />
                  </div>
                )}
                {error && <small className="video-upload-error" role="alert">{error}</small>}
              </li>
            ))}
          </ul>}
          <div className="video-upload-footer">
            {ready.length > 0 && (
              <UiButton unstyled type="submit" className="video-upload-submit" disabled={uploading}>
                เริ่มอัปโหลด ({ready.length})
              </UiButton>
            )}
            {!uploading && failed.length > 0 && (
              <UiButton unstyled type="button" className="video-upload-retry" onClick={retryFailed}>ลองอัปโหลดอีกครั้ง</UiButton>
            )}
            <UiButton unstyled type="button" className="video-upload-retry" disabled={uploading} onClick={closeDialog}>
              เสร็จสิ้น
            </UiButton>
          </div>
        </form>
        <dialog
          ref={removeDialog}
          className="video-upload-confirm"
          aria-labelledby="video-upload-confirm-title"
          onClose={() => setFileToRemove(null)}
        >
          <h3 id="video-upload-confirm-title">เอาวิดีโอออกจากรายการ?</h3>
          <p>ต้องการเอา “{fileToRemove?.name}” ออกจากรายการอัปโหลดใช่ไหม?</p>
          <div className="video-upload-footer">
            <UiButton unstyled type="button" className="video-upload-retry" onClick={() => removeDialog.current.close()}>ยกเลิก</UiButton>
            <UiButton unstyled type="button" className="video-upload-confirm-remove" onClick={confirmRemove}>ตกลง</UiButton>
          </div>
        </dialog>
      </dialog>
    </>
  )
}
