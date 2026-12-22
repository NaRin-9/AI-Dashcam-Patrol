import UiButton from '@/components/ui/Button'
import { useState } from 'react'
import { Alert, Button as AntButton, Input } from 'antd'
import { KeyRound } from 'lucide-react'
import { apiPut } from '@/services/api'
import SettingsLink from './SettingsLink'

const passwordFields = [
  { key: 'oldPassword', label: 'currentPassword', autoComplete: 'current-password' },
  { key: 'newPassword', label: 'newPassword', autoComplete: 'new-password' },
  { key: 'confirmPassword', label: 'confirmPassword', autoComplete: 'new-password' },
]
const emptyPasswords = { oldPassword: '', newPassword: '', confirmPassword: '' }

export default function AccountSecurity() {
  return (
    <section className="dash-panel" aria-labelledby="security-title">
      <header><h2 id="security-title">บัญชีและความปลอดภัย</h2></header>
      <SettingsLink
        to="/settings/security/password"
        title="เปลี่ยนรหัสผ่าน"
        description="เปลี่ยนรหัสผ่านบัญชีของคุณ"
        Icon={KeyRound}
      />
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
      setError('passwordShort')
      return
    }
    if (new TextEncoder().encode(newPassword).length > 72) {
      setError('passwordLong')
      return
    }
    if (newPassword !== confirmPassword) {
      setError('passwordMismatch')
      return
    }

    setError('')
    setSaving(true)
    try {
      await apiPut('/users/me/password', { oldPassword, newPassword })
      setPasswords(emptyPasswords)
      setSaved(true)
    } catch (error) {
      setError(error.status === 400 ? error.message : 'passwordError')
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
            {{ currentPassword: 'รหัสผ่านปัจจุบัน', newPassword: 'รหัสผ่านใหม่', confirmPassword: 'ยืนยันรหัสผ่านใหม่' }[label]}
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
        {error && <Alert type="error" showIcon title={{ passwordShort: 'รหัสผ่านต้องมีอย่างน้อย 8 ตัวอักษร', passwordLong: 'รหัสผ่านยาวเกินไป', passwordMismatch: 'รหัสผ่านไม่ตรงกัน', passwordError: 'เปลี่ยนรหัสผ่านไม่สำเร็จ' }[error] ?? error} />}
        {saved && <p className="settings-success" role="status">บันทึกรหัสผ่านแล้ว</p>}
        <UiButton as={AntButton} type="primary" htmlType="submit" loading={saving}>เปลี่ยนรหัสผ่าน</UiButton>
      </form>
    </section>
  )
}
