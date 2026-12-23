import UiButton from '@/components/ui/Button'
import { useEffect, useState } from 'react'
import { Alert, Button as AntButton, Input } from 'antd'
import AppShell from '@/components/layout/app-shell/AppShell'
import UserIcon from '@/components/ui/UserIcon'
import { useAuth } from '@/contexts/AuthContext'
import { apiGet, apiPut } from '@/services/api'
import ProfileAvatar from './ProfileAvatar'
import './profile.css'

const personalFields = [
  { key: 'employeeCode', label: 'รหัสพนักงาน' },
  { key: 'department', label: 'สังกัด/ฝ่าย' },
  { key: 'utilityRegion', label: 'การไฟฟ้าเขต' },
  { key: 'province', label: 'จังหวัด' },
]

const contactFields = [
  { key: 'officePhone', label: 'เบอร์โทรศัพท์สำนักงาน', type: 'tel', autoComplete: 'work tel', maxLength: 64 },
  { key: 'mobilePhone', label: 'เบอร์โทรศัพท์มือถือ', type: 'tel', autoComplete: 'mobile tel', maxLength: 64 },
  { key: 'email', label: 'อีเมล', type: 'email', autoComplete: 'email', maxLength: 255 },
]

function ProfileDetails({ fields, profile }) {
  return (
    <dl className="profile-details">
      {fields.map(({ key, label }) => (
        <div key={key}>
          <dt>{label}</dt>
          <dd>{profile[key] || 'ยังไม่ระบุ'}</dd>
        </div>
      ))}
    </dl>
  )
}

export default function ProfilePage() {
  const { updateAccountEmail } = useAuth()
  const [profile, setProfile] = useState(null)
  const [avatar, setAvatar] = useState(null)
  const [loadError, setLoadError] = useState(false)
  const [loadVersion, setLoadVersion] = useState(0)
  const [draft, setDraft] = useState(null)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    const request = new AbortController()
    apiGet('/users/me', { signal: request.signal })
      .then(({ user, avatar }) => {
        if (!request.signal.aborted) {
          setProfile(user)
          setAvatar(avatar)
        }
      })
      .catch(() => { if (!request.signal.aborted) setLoadError(true) })
    return () => request.abort()
  }, [loadVersion])

  function openEditor() {
    setDraft(Object.fromEntries(contactFields.map(({ key }) => [key, profile[key] ?? ''])))
    setSaveError('')
    setSaved(false)
  }

  async function saveContact(event) {
    event.preventDefault()
    if (saving) return
    const changes = {}
    for (const { key } of contactFields) {
      const value = draft[key].trim()
      if (value !== (profile[key] ?? '')) changes[key] = value
    }
    if (!Object.keys(changes).length) {
      setDraft(null)
      return
    }

    setSaving(true)
    setSaveError('')
    try {
      const { user } = await apiPut('/users/me', changes)
      setProfile(user)
      updateAccountEmail(user.id, user.email)
      setDraft(null)
      setSaved(true)
    } catch (error) {
      setSaveError(error.status ? error.message : 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ กรุณาลองอีกครั้ง')
    } finally {
      setSaving(false)
    }
  }

  const displayName = profile && ([profile.firstName, profile.lastName].filter(Boolean).join(' ').trim() || profile.username)

  return (
    <AppShell activePage="profile" title="โปรไฟล์">
      <div className="dash-grid profile-grid">
        {loadError ? (
          <Alert type="error" showIcon title="โหลดโปรไฟล์ไม่สำเร็จ" action={
            <UiButton as={AntButton} onClick={() => { setLoadError(false); setLoadVersion((version) => version + 1) }}>ลองอีกครั้ง</UiButton>
          } />
        ) : !profile ? (
          <p className="dash-empty" role="status">กำลังโหลดโปรไฟล์…</p>
        ) : (
          <>
            <section className="dash-panel profile-identity" aria-label="บัญชีผู้ใช้">
              <ProfileAvatar displayName={displayName} initialAvatar={avatar} />
              <div>
                <h2>{displayName}</h2>
                <p>ตำแหน่ง: {profile.jobTitle || 'ยังไม่ระบุ'}</p>
              </div>
            </section>
            <section className="dash-panel" aria-labelledby="profile-personal-title">
              <header><h2 id="profile-personal-title">ข้อมูลส่วนตัว</h2></header>
              <ProfileDetails fields={personalFields} profile={profile} />
            </section>
            <section className="dash-panel" aria-labelledby="profile-contact-title">
              <header>
                <h2 id="profile-contact-title">ช่องทางการติดต่อ</h2>
                {!draft && <UiButton as={AntButton} icon={<UserIcon name="pencil" size={16} />} onClick={openEditor}>แก้ไขข้อมูลติดต่อ</UiButton>}
              </header>
              {draft ? (
                <form className="profile-contact-form" onSubmit={saveContact}>
                  {contactFields.map(({ key, label, ...inputProps }, index) => (
                    <label key={key}>
                      {label}
                      <Input
                        {...inputProps}
                        value={draft[key]}
                        required={key === 'email'}
                        autoFocus={index === 0}
                        disabled={saving}
                        onChange={(event) => setDraft({ ...draft, [key]: event.target.value })}
                      />
                    </label>
                  ))}
                  {saveError && <Alert type="error" showIcon title={saveError} />}
                  <div className="profile-form-actions">
                    <UiButton as={AntButton} htmlType="button" onClick={() => setDraft(null)} disabled={saving}>ยกเลิก</UiButton>
                    <UiButton as={AntButton} type="primary" htmlType="submit" loading={saving}>บันทึก</UiButton>
                  </div>
                </form>
              ) : <ProfileDetails fields={contactFields} profile={profile} />}
              {saved && <p className="profile-save-status" role="status">บันทึกข้อมูลติดต่อแล้ว</p>}
            </section>
          </>
        )}
      </div>
    </AppShell>
  )
}
