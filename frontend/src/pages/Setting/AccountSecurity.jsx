import { useState } from 'react'
import { Alert, Button, Input } from 'antd'
import { KeyRound } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { apiPut } from '@/services/api'
import SettingsLink from './SettingsLink'

const passwordFields = [
  { key: 'oldPassword', label: 'รหัสผ่านปัจจุบัน', autoComplete: 'current-password' },
  { key: 'newPassword', label: 'รหัสผ่านใหม่', autoComplete: 'new-password' },
  { key: 'confirmPassword', label: 'ยืนยันรหัสผ่านใหม่', autoComplete: 'new-password' },
]
const emptyPasswords = { oldPassword: '', newPassword: '', confirmPassword: '' }

export default function AccountSecurity() {
  const { logoutAll } = useAuth()
  return (
    <section className="dash-panel" aria-labelledby="security-title">
      <header><h2 id="security-title">บัญชีและความปลอดภัย</h2></header>
      <SettingsLink
        to="/settings/security/password"
        title="เปลี่ยนรหัสผ่าน"
        description="ตั้งรหัสผ่านใหม่สำหรับบัญชีนี้"
        Icon={KeyRound}
      />
      <div className="settings-row settings-logout-row">
        <div>
          <strong>เซสชันที่เข้าสู่ระบบ</strong>
          <p>ให้อุปกรณ์ทั้งหมดเข้าสู่ระบบใหม่เมื่อเซสชันหมดอายุ</p>
        </div>
        <Button danger onClick={logoutAll}>ออกจากระบบทุกอุปกรณ์</Button>
      </div>
    </section>
  )
}

export function ChangePassword() {
  const [passwords, setPasswords] = useState(emptyPasswords)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)

  async function changePassword(event) {
    event.preventDefault()
    if (saving) return
    const { oldPassword, newPassword, confirmPassword } = passwords
    setSaved(false)

    if (Array.from(newPassword).length < 8) {
      setError('รหัสผ่านใหม่ต้องมีอย่างน้อย 8 ตัวอักษร')
      return
    }
    if (new TextEncoder().encode(newPassword).length > 72) {
      setError('รหัสผ่านใหม่ยาวเกินไป กรุณาใช้รหัสผ่านที่สั้นลง')
      return
    }
    if (newPassword !== confirmPassword) {
      setError('รหัสผ่านใหม่และรหัสผ่านยืนยันไม่ตรงกัน')
      return
    }

    setError('')
    setSaving(true)
    try {
      await apiPut('/users/me/password', { oldPassword, newPassword })
      setPasswords(emptyPasswords)
      setSaved(true)
    } catch (error) {
      setError(error.status === 400 ? error.message : 'เปลี่ยนรหัสผ่านไม่สำเร็จ กรุณาลองอีกครั้ง')
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="dash-panel" aria-labelledby="password-title">
      <header><h2 id="password-title">เปลี่ยนรหัสผ่าน</h2></header>
      <form className="settings-password-form" onSubmit={changePassword} aria-labelledby="password-title">
        {passwordFields.map(({ key, label, autoComplete }) => (
          <label key={key}>
            {label}
            <Input.Password
              name={key}
              autoComplete={autoComplete}
              value={passwords[key]}
              onChange={(event) => setPasswords({ ...passwords, [key]: event.target.value })}
              required
              disabled={saving}
            />
          </label>
        ))}
        {error && <Alert type="error" showIcon title={error} />}
        {saved && <p className="settings-success" role="status">เปลี่ยนรหัสผ่านแล้ว</p>}
        <Button type="primary" htmlType="submit" loading={saving}>เปลี่ยนรหัสผ่าน</Button>
      </form>
    </section>
  )
}
