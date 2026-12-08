import UiButton from '@/components/ui/Button'
import { useRef, useState } from 'react'
import {
  Trash,
  Plus,
  XCircle,
  FileUp,
  Pencil,
  Check
} from 'lucide-react'
import { uploadVideo } from '@/services/api'
import UploadProgress from './UploadProgress'
import './video-upload.css'

const formatSize = new Intl.NumberFormat('th-TH', {
  maximumFractionDigits: 1
})

function isValidName(name) {
  const value = name.trim()

  return (
    value.length > 0 &&
    Array.from(value).length <= 255 &&
    !/[\\/\u0000]/.test(value)
  )
}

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
  const [editing, setEditing] = useState(null)

  const ready = items.filter(
    (item) => item.status === 'ready'
  )

  const failed = items.filter(
    (item) => item.status === 'failed'
  )

  const savedCount = items.filter(
    (item) => item.status === 'saved'
  ).length

  const hasUnsavedFiles = items.some(
    (item) => item.status !== 'saved'
  )

  // เพิ่มไฟล์วิดีโอ
  function addFiles(files) {
    if (running.current) return

    const accepted = []
    const rejected = []
    const duplicated = []

    const keys = new Set(
      items.map(({ file }) =>
        `${file.name}:${file.size}:${file.lastModified}`
      )
    )

    for (const file of files) {
      if (
        !/\.(mp4|mov)$/i.test(file.name) ||
        file.size <= 0
      ) {
        rejected.push(file.name)
        continue
      }

      const key =
        `${file.name}:${file.size}:${file.lastModified}`

      if (keys.has(key)) {
        duplicated.push(file.name)
        continue
      }

      keys.add(key)

      accepted.push({
        id: nextId.current++,
        file,
        displayName: file.name,
        status: 'ready',
        progress: 0,
        error: ''
      })
    }

    setItems((current) => [...current, ...accepted])

    const messages = []

    if (rejected.length) {
      messages.push(
        `ไฟล์ไม่รองรับ: ${rejected.join(', ')}`
      )
    }

    if (duplicated.length) {
      messages.push(
        `ไฟล์ซ้ำ: ${duplicated.join(', ')}`
      )
    }

    setNotice(messages.join(' · '))
  }

  // อัปเดตข้อมูลรายไฟล์
  function update(id, changes) {
    setItems((current) =>
      current.map((item) =>
        item.id === id
          ? { ...item, ...changes }
          : item
      )
    )
  }

  // ลบไฟล์หรือยกเลิกการอัปโหลด
  function removeFile(id) {
    const active = activeUpload.current

    if (active?.id === id) {
      if (active.progress >= 100) return

      active.controller.abort()
    } else {
      queue.current = queue.current.filter(
        (item) => item.id !== id
      )
    }

    setItems((current) =>
      current.filter((item) => item.id !== id)
    )
  }

  // ยืนยันการลบไฟล์
  function confirmRemove() {
    if (fileToRemove) {
      removeFile(fileToRemove.id)
    }

    removeDialog.current.close()
  }

  // เริ่มอัปโหลดวิดีโอ
  async function startUploads(files) {
    if (running.current || !files.length) return

    const invalidFile = files.find(
      (item) => !isValidName(item.displayName)
    )

    if (invalidFile) {
      setNotice(
        `ชื่อวิดีโอไม่ถูกต้อง: ${invalidFile.file.name}`
      )
      return
    }

    setNotice('')

    const uploadFiles = files.map((item) => ({
      ...item,
      displayName: item.displayName.trim()
    }))

    queue.current.push(...uploadFiles)

    const ids = new Set(
      uploadFiles.map((item) => item.id)
    )

    setItems((current) =>
      current.map((item) =>
        ids.has(item.id)
          ? {
            ...item,
            displayName: item.displayName.trim(),
            status: 'queued',
            progress: 0,
            error: ''
          }
          : item
      )
    )

    running.current = true
    setUploading(true)
    setDragging(false)

    let shouldRefresh = false

    try {
      while (queue.current.length > 0) {
        const { id, file, displayName } =
          queue.current.shift()

        const controller = new AbortController()

        const active = {
          id,
          controller,
          progress: 0
        }

        activeUpload.current = active

        update(id, {
          status: 'uploading',
          progress: 0,
          error: ''
        })

        try {
          await uploadVideo(
            file,
            (progress) => {
              active.progress = progress

              update(id, { progress })
            },
            {
              signal: controller.signal,
              displayName
            }
          )

          update(id, {
            status: 'saved',
            progress: 100,
            error: ''
          })

          shouldRefresh = true

        } catch (error) {
          if (controller.signal.aborted) {
            shouldRefresh = true
          } else {
            update(id, {
              status: 'failed',
              error:
                error.message ||
                'อัปโหลดวิดีโอไม่สำเร็จ'
            })
          }
        } finally {
          activeUpload.current = null
        }
      }
    } finally {
      running.current = false
      setUploading(false)
    }

    if (shouldRefresh) {
      onUploaded?.()
    }
  }

  // Submit
  function submit(event) {
    event.preventDefault()

    if (running.current || !ready.length) return

    startUploads(ready)
  }

  // Retry รายไฟล์
  function retryFile(item) {
    if (running.current) return

    startUploads([item])
  }

  // Retry ทุกไฟล์ที่ล้มเหลว
  function retryFailed() {
    if (running.current || !failed.length) return

    startUploads(failed)
  }

  // ปิด Dialog
  function closeDialog() {
    if (running.current) return

    if (
      hasUnsavedFiles &&
      !window.confirm(
        'ยังมีวิดีโอที่อัปโหลดไม่สำเร็จ ต้องการปิดหน้าต่างหรือไม่?'
      )
    ) {
      return
    }

    dialog.current.close()
  }

  // Reset Dialog
  function resetDialog() {
    setItems([])
    setNotice('')
    setDragging(false)
    setFileToRemove(null)

    queue.current = []
    activeUpload.current = null
  }

  return (
    <>
      {/* Upload Trigger */}
      <UiButton
        unstyled
        type="button"
        className="video-upload-trigger"
        onClick={() => dialog.current.showModal()}
      >
        <Plus size={18} aria-hidden="true" />
        อัปโหลดวิดีโอ
      </UiButton>

      {/* Upload Dialog */}
      <dialog
        ref={dialog}
        className="video-upload"
        aria-labelledby="video-upload-title"
        onCancel={(event) => {
          if (event.target !== event.currentTarget) return

          event.preventDefault()
          closeDialog()
        }}
        onClose={(event) => {
          if (event.target !== event.currentTarget) return

          resetDialog()
        }}
      >
        <form onSubmit={submit}>

          {/* Header */}
          <div className="video-upload-heading">
            <h2 id="video-upload-title">
              อัปโหลดวิดีโอ
            </h2>

            <UiButton
              unstyled
              type="button"
              className="video-upload-close"
              aria-label="ปิด"
              disabled={uploading}
              onClick={closeDialog}
            >
              <XCircle
                size={24}
                strokeWidth={1.8}
                aria-hidden="true"
              />
            </UiButton>
          </div>

          {/* Drop Zone */}
          <label
            className={[
              'video-upload-drop',
              dragging ? 'is-dragging' : '',
              uploading ? 'is-disabled' : ''
            ].filter(Boolean).join(' ')}
            onDragOver={(event) => {
              event.preventDefault()

              if (!running.current) {
                setDragging(true)
              }
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => {
              event.preventDefault()
              setDragging(false)

              if (!running.current) {
                addFiles(event.dataTransfer.files)
              }
            }}
          >
            <input
              type="file"
              className="sr-only"
              accept=".mp4,.mov,video/mp4,video/quicktime"
              multiple
              disabled={uploading}
              aria-label="เลือกไฟล์วิดีโอ"
              onChange={(event) => {
                addFiles(event.currentTarget.files)
                event.currentTarget.value = ''
              }}
            />

            <FileUp
              size={42}
              strokeWidth={1.4}
              aria-hidden="true"
            />

            <span>
              {uploading ? (
                'กำลังอัปโหลดวิดีโอ'
              ) : (
                <>
                  ลากวิดีโอมาวาง หรือ{' '}
                  <strong>
                    {items.length
                      ? 'เลือกวิดีโอเพิ่ม'
                      : 'เลือกวิดีโอ'}
                  </strong>
                </>
              )}
            </span>
          </label>

          <p className="video-upload-hint">
            รองรับไฟล์ MP4 และ MOV
          </p>

          {/* Notice */}
          {notice && (
            <p
              className="video-upload-error"
              role="alert"
            >
              {notice}
            </p>
          )}

          {/* Upload Count */}
          {items.length > 1 && (
            <p
              className="video-upload-hint"
              role="status"
            >
              อัปโหลดแล้ว {savedCount} จาก {items.length} ไฟล์
            </p>
          )}

          {/* File List */}
          {items.length > 0 && (
            <ul
              className="video-upload-items"
              aria-label="ไฟล์วิดีโอ"
            >
              {items.map((item) => {
                const {
                  id,
                  file,
                  displayName,
                  status,
                  progress,
                  error
                } = item

                const canEdit =
                  !uploading &&
                  (
                    status === 'ready' ||
                    status === 'failed'
                  )

                return (
                  <li key={id}>

                    {/* File Information */}
                    <div className="video-upload-file">

                      {/* Video Name */}
                      <div className="video-upload-name-edit">
                        {editing === id && canEdit ? (
                          <>
                            <input
                              type="text"
                              className="video-upload-name-input"
                              aria-label="ชื่อวิดีโอ"
                              value={displayName ?? file.name}
                              placeholder="ระบุชื่อวิดีโอ"
                              autoComplete="off"
                              autoFocus
                              maxLength={255}
                              onChange={(event) => {
                                update(id, {
                                  displayName: event.target.value
                                })
                              }}
                              onKeyDown={(event) => {
                                if (event.key === 'Enter') {
                                  event.preventDefault()

                                  if (isValidName(displayName)) {
                                    update(id, {
                                      displayName: displayName.trim()
                                    })
                                    setEditing(null)
                                  }
                                }
                              }}
                            />

                            <button
                              type="button"
                              className="video-upload-edit-button"
                              aria-label="ยืนยันชื่อวิดีโอ"
                              disabled={!isValidName(displayName)}
                              onClick={() => {
                                update(id, {
                                  displayName: displayName.trim()
                                })
                                setEditing(null)
                              }}
                            >
                              <Check size={18} />
                            </button>
                          </>
                        ) : (
                          <>
                            <strong>{displayName ?? file.name}</strong>

                            {canEdit && (
                              <button
                                type="button"
                                className="video-upload-edit-button"
                                aria-label="แก้ไขชื่อวิดีโอ"
                                title="แก้ไขชื่อวิดีโอ"
                                onClick={() => setEditing(id)}
                              >
                                <Pencil size={16} />
                              </button>
                            )}
                          </>
                        )}
                      </div>

                      {/* Original Filename */}
                      {displayName !== file.name && (
                        <small className="video-upload-original-name" title={file.name}>
                          ไฟล์ต้นฉบับ: {file.name}
                        </small>
                      )}

                      {/* Invalid Name */}
                      {canEdit &&
                        !isValidName(displayName) && (
                          <small className="video-upload-error">
                            กรุณาระบุชื่อที่ถูกต้อง
                            และห้ามมี / หรือ \
                          </small>
                        )}

                      {/* File Size */}
                      <small>
                        {formatSize.format(
                          file.size / 1024 / 1024
                        )} MB
                      </small>

                      {/* Status */}
                      {status === 'ready' && (
                        <small>รออัปโหลด</small>
                      )}

                      {status === 'queued' && (
                        <small>รอคิวอัปโหลด</small>
                      )}

                      {status === 'uploading' &&
                        progress < 100 && (
                          <small>กำลังอัปโหลด</small>
                        )}

                      {status === 'uploading' &&
                        progress >= 100 && (
                          <small role="status">
                            ส่งไฟล์ครบแล้ว กำลังรอเซิร์ฟเวอร์ยืนยัน
                          </small>
                        )}

                      {status === 'failed' && (
                        <small className="video-upload-error">
                          อัปโหลดไม่สำเร็จ
                        </small>
                      )}
                    </div>

                    {/* File Actions */}
                    {status === 'saved' ? (
                      <small
                        className="video-upload-success"
                        role="status"
                      >
                        อัปโหลดแล้ว · รอประมวลผล
                      </small>
                    ) : (
                      <UiButton
                        unstyled
                        type="button"
                        className={
                          status === 'uploading'
                            ? 'video-upload-retry video-upload-file-action'
                            : 'video-upload-retry video-upload-file-action is-remove'
                        }
                        aria-label={`${status === 'uploading'
                          ? 'ยกเลิกอัปโหลด'
                          : 'เอาออกจากรายการ'
                          } ${displayName || file.name}`}
                        disabled={
                          status === 'uploading' &&
                          progress >= 100
                        }
                        onClick={() => {
                          if (status === 'uploading') {
                            removeFile(id)
                          } else {
                            setFileToRemove({
                              id,
                              name: displayName || file.name
                            })

                            removeDialog.current.showModal()
                          }
                        }}
                      >
                        {status === 'uploading' ? (
                          'ยกเลิกอัปโหลด'
                        ) : (
                          <Trash
                            size={18}
                            aria-hidden="true"
                          />
                        )}
                      </UiButton>
                    )}

                    {/* Upload Progress */}
                    {status !== 'ready' &&
                      status !== 'queued' && (
                        <div className="video-upload-progress">
                          <UploadProgress
                            percent={
                              status === 'saved'
                                ? 100
                                : progress
                            }
                            status={
                              status === 'failed'
                                ? 'exception'
                                : status === 'saved'
                                  ? 'success'
                                  : 'active'
                            }
                            label={`ความคืบหน้า ${displayName}`}
                          />
                        </div>
                      )}

                    {/* Error Message */}
                    {error && (
                      <small
                        className="video-upload-error"
                        role="alert"
                      >
                        {error}
                      </small>
                    )}

                    {/* Retry Single File */}
                    {status === 'failed' && !uploading && (
                      <UiButton
                        unstyled
                        type="button"
                        className="video-upload-retry"
                        disabled={!isValidName(displayName)}
                        onClick={() => retryFile(item)}
                      >
                        ลองอีกครั้ง
                      </UiButton>
                    )}
                  </li>
                )
              })}
            </ul>
          )}

          {/* Footer */}
          <div className="video-upload-footer">

            {ready.length > 0 && (
              <UiButton
                unstyled
                type="submit"
                className="video-upload-submit"
                disabled={
                  uploading ||
                  ready.some(
                    (item) => !isValidName(item.displayName)
                  )
                }
              >
                เริ่มอัปโหลด ({ready.length})
              </UiButton>
            )}

            {!uploading && failed.length > 1 && (
              <UiButton
                unstyled
                type="button"
                className="video-upload-retry"
                disabled={
                  failed.some(
                    (item) => !isValidName(item.displayName)
                  )
                }
                onClick={retryFailed}
              >
                ลองอัปโหลดทั้งหมดอีกครั้ง
              </UiButton>
            )}

            <UiButton
              unstyled
              type="button"
              className="video-upload-retry"
              disabled={uploading}
              onClick={closeDialog}
            >
              {items.length > 0 && !hasUnsavedFiles
                ? 'เสร็จสิ้น'
                : 'ยกเลิก'}
            </UiButton>
          </div>
        </form>

        {/* Confirm Remove Dialog */}
        <dialog
          ref={removeDialog}
          className="video-upload-confirm"
          aria-labelledby="video-upload-confirm-title"
          onClose={() => setFileToRemove(null)}
        >
          <h3 id="video-upload-confirm-title">
            เอาวิดีโอออกจากรายการ?
          </h3>

          <p>
            ต้องการเอา “{fileToRemove?.name}”
            ออกจากรายการอัปโหลดใช่ไหม?
          </p>

          <div className="video-upload-footer">
            <UiButton
              unstyled
              type="button"
              className="video-upload-retry"
              onClick={() => removeDialog.current.close()}
            >
              ยกเลิก
            </UiButton>

            <UiButton
              unstyled
              type="button"
              className="video-upload-confirm-remove"
              onClick={confirmRemove}
            >
              ตกลง
            </UiButton>
          </div>
        </dialog>
      </dialog>
    </>
  )
}
