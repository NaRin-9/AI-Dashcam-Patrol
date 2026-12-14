import UiButton from '@/components/ui/Button'
import { useRef, useState } from 'react'
import { Button as AntButton, message } from 'antd'
import UserIcon from '@/components/ui/UserIcon'
import { apiPutWithProgress } from '@/services/api'
import { useAuth } from '@/contexts/AuthContext'

const avatarSize = 256
const maxFileSize = 12 * 1024 * 1024

async function prepareAvatar(file) {
  const bitmap = await createImageBitmap(file)
  try {
    const canvas = document.createElement('canvas')
    canvas.width = avatarSize
    canvas.height = avatarSize
    const context = canvas.getContext('2d', { alpha: false })
    context.fillStyle = '#fff'
    context.fillRect(0, 0, avatarSize, avatarSize)
    const side = Math.min(bitmap.width, bitmap.height)
    const left = (bitmap.width - side) / 2
    const top = (bitmap.height - side) / 2
    context.drawImage(bitmap, left, top, side, side, 0, 0, avatarSize, avatarSize)
    return canvas.toDataURL('image/jpeg', 0.86).split(',')[1]
  } finally {
    bitmap.close()
  }
}

export default function ProfileAvatar({ displayName, initialAvatar }) {
  const { setAvatar: setHeaderAvatar } = useAuth()
  const picker = useRef(null)
  const [avatar, setAvatar] = useState(initialAvatar)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  const [progress, setProgress] = useState(null)

  async function changeAvatar(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || saving) return

    setError('')
    setSaved(false)
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > maxFileSize) {
      setError('กรุณาเลือกไฟล์ JPG, PNG หรือ WebP ขนาดไม่เกิน 12 MB')
      return
    }

    setSaving(true)
    setProgress(null)
    try {
      const nextAvatar = await prepareAvatar(file)
      setProgress(0)
      await apiPutWithProgress('/users/me/avatar', { avatar: nextAvatar }, setProgress)
      setProgress(100)
      setAvatar(nextAvatar)
      setHeaderAvatar(nextAvatar)
      setSaved(true)
      message.success('อัปโหลดรูปโปรไฟล์เสร็จแล้ว')
    } catch (error) {
      setError(error.status ? error.message : 'เปลี่ยนรูปโปรไฟล์ไม่สำเร็จ กรุณาลองอีกครั้ง')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="profile-avatar-editor">
      <div className="profile-avatar" aria-hidden="true">
        {avatar
          ? <img src={`data:image/jpeg;base64,${avatar}`} alt="" />
          : Array.from(displayName)[0]?.toUpperCase()}
      </div>
      <div className="profile-avatar-controls">
        <input ref={picker} type="file" accept="image/jpeg,image/png,image/webp" onChange={changeAvatar} hidden />
        <UiButton as={AntButton}
          icon={<UserIcon name="pencil" size={16} />}
          loading={saving}
          onClick={() => picker.current?.click()}
        >
          เปลี่ยนรูปโปรไฟล์
        </UiButton>
      </div>
      {error && <p className="profile-avatar-error" role="alert">{error}</p>}
      {saving && <div className="profile-avatar-loading" role="status" aria-label={progress === null ? 'กำลังเตรียมรูปโปรไฟล์' : progress >= 99 ? 'กำลังบันทึกรูปโปรไฟล์' : `กำลังอัปโหลดรูปโปรไฟล์ ${progress} เปอร์เซ็นต์`}>
        {progress === null
          ? <div className="profile-avatar-spinner" aria-hidden="true" />
          : <svg className="profile-avatar-progress" viewBox="0 0 80 80" aria-hidden="true"><circle className="profile-avatar-progress-track" cx="40" cy="40" r="34" /><circle className="profile-avatar-progress-fill" cx="40" cy="40" r="34" pathLength="100" strokeDasharray={`${progress} 100`} /><text x="40" y="40" textAnchor="middle" dominantBaseline="central">{progress}%</text></svg>}
      </div>}
      {saved && <p className="profile-avatar-status" role="status">บันทึกรูปโปรไฟล์แล้ว</p>}
    </div>
  )
}
