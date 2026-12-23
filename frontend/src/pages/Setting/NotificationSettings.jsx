import UiButton from '@/components/ui/Button'
import { useState } from 'react'
import { Alert, Button as AntButton, Switch } from 'antd'
import { useNotificationAlerts } from '@/contexts/NotificationContext'

export default function NotificationSettings() {
  const { notificationPreferences, retryPreferences, updateVideoUploadPreference } = useNotificationAlerts()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function changeVideoUploads(enabled) {
    if (saving) return
    setSaving(true)
    setError('')
    try {
      await updateVideoUploadPreference(enabled)
    } catch {
      setError('บันทึกการตั้งค่าการแจ้งเตือนไม่สำเร็จ กรุณาลองอีกครั้ง')
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="dash-panel" aria-labelledby="notification-settings-title">
      <header><h2 id="notification-settings-title">การแจ้งเตือน</h2></header>
      {notificationPreferences?.error ? (
        <Alert
          type="error"
          showIcon
          title="โหลดการตั้งค่าการแจ้งเตือนไม่สำเร็จ"
          action={<UiButton as={AntButton} onClick={retryPreferences}>ลองอีกครั้ง</UiButton>}
        />
      ) : !notificationPreferences ? (
        <p className="dash-empty" role="status">กำลังโหลดการตั้งค่าการแจ้งเตือน...</p>
      ) : (
        <>
          <div className="settings-row">
            <div>
              <strong id="video-upload-notice-label">อัปโหลดวิดีโอ</strong>
              <p id="video-upload-notice-description">แจ้งเตือนเมื่ออัปโหลดวิดีโอเสร็จสิ้น</p>
            </div>
            <Switch
              aria-labelledby="video-upload-notice-label"
              aria-describedby="video-upload-notice-description"
              checked={notificationPreferences.enabled}
              loading={saving}
              disabled={saving}
              onChange={changeVideoUploads}
            />
          </div>
          {error && <Alert className="settings-row-error" type="error" showIcon title={error} />}
        </>
      )}
    </section>
  )
}
