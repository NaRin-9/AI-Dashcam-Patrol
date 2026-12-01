import { Bell, ChevronLeft, Monitor, Moon, Shield, Sun } from 'lucide-react'
import AppShell from '@/components/layout/app-shell/AppShell'
import { useAppearance } from '@/contexts/AppearanceContext'
import { Link } from '@/routes/router'
import AccountSecurity, { ChangePassword } from './AccountSecurity'
import NotificationSettings from './NotificationSettings'
import SettingsLink from './SettingsLink'
import './Setting-page.css'

const options = [
  { value: 'light', label: 'สว่าง', Icon: Sun },
  { value: 'dark', label: 'มืด', Icon: Moon },
  { value: 'system', label: 'ตามระบบ', Icon: Monitor },
]

function AppearanceSettings() {
  const { preference, resolvedTheme, changePreference } = useAppearance()

  return (
    <section className="dash-panel" aria-labelledby="appearance-title">
      <header><h2 id="appearance-title">การแสดงผล</h2></header>
      <fieldset className="appearance-fieldset" aria-describedby="appearance-description">
        <legend>ธีม</legend>
        <p id="appearance-description">เลือกธีมสำหรับเบราว์เซอร์นี้</p>
        <div className="appearance-options">
          {options.map(({ value, label, Icon }) => (
            <label key={value} className="appearance-option">
              <input
                type="radio"
                name="appearance"
                value={value}
                checked={preference === value}
                onChange={() => changePreference(value)}
              />
              <Icon size={20} aria-hidden="true" />
              <span>{label}</span>
            </label>
          ))}
        </div>
        {preference === 'system' && (
          <p className="appearance-system-status">ขณะนี้ระบบใช้ธีม{resolvedTheme === 'dark' ? 'มืด' : 'สว่าง'}</p>
        )}
      </fieldset>
    </section>
  )
}

const categories = [
  { to: '/settings/appearance', title: 'การแสดงผล', description: 'ธีมสว่าง มืด หรือตามระบบ', Icon: Monitor },
  { to: '/settings/security', title: 'บัญชีและความปลอดภัย', description: 'รหัสผ่านและอุปกรณ์ที่เข้าสู่ระบบ', Icon: Shield },
  { to: '/settings/notifications', title: 'การแจ้งเตือน', description: 'ป๊อปอัปเมื่ออัปโหลดวิดีโอสำเร็จ', Icon: Bell },
]

function SettingsMenu() {
  return (
    <nav className="dash-panel settings-menu" aria-label="หมวดการตั้งค่า">
      {categories.map((category) => <SettingsLink key={category.to} {...category} />)}
    </nav>
  )
}

const settingsBack = { to: '/settings', label: 'กลับหน้าตั้งค่า' }
const securityBack = { to: '/settings/security', label: 'กลับหน้าบัญชีและความปลอดภัย' }
const sections = {
  home: { title: 'ตั้งค่า', Content: SettingsMenu },
  appearance: { title: 'การแสดงผล', Content: AppearanceSettings, backLink: settingsBack },
  security: { title: 'บัญชีและความปลอดภัย', Content: AccountSecurity, backLink: settingsBack },
  notifications: { title: 'การแจ้งเตือน', Content: NotificationSettings, backLink: settingsBack },
  password: { title: 'เปลี่ยนรหัสผ่าน', Content: ChangePassword, backLink: securityBack },
}

export default function SettingPage({ section }) {
  const { title, Content, backLink } = sections[section]

  return (
    <AppShell activePage="settings" title={title} backLink={backLink}>
      {backLink && (
        <Link className="settings-back" to={backLink.to}>
          <ChevronLeft size={16} aria-hidden="true" /> {backLink.label}
        </Link>
      )}
      <Content />
    </AppShell>
  )
}
