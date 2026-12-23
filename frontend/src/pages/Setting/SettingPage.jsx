import { Bell, ChevronLeft, Monitor, Moon, Shield, Sun } from 'lucide-react'
import AppShell from '@/components/layout/app-shell/AppShell'
import { useAppearance } from '@/contexts/AppearanceContext'
import { useAuth } from '@/contexts/AuthContext'
import useMediaQuery from '@/hooks/useMediaQuery'
import { Link } from '@/routes/router'
import AccountSecurity, { ChangePassword } from './AccountSecurity'
import NotificationSettings from './NotificationSettings'
import SettingsLink from './SettingsLink'
import './Setting-page.css'

const options = [
  { value: 'light', label: 'light', Icon: Sun },
  { value: 'dark', label: 'dark', Icon: Moon },
  { value: 'system', label: 'system', Icon: Monitor },
]

function AppearanceSettings() {
  const { preference, resolvedTheme, changePreference, fontSize, changeFontSize } = useAppearance()

  return (
    <div className="settings-appearance-panels">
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
                <span>{{ light: 'สว่าง', dark: 'มืด', system: 'ตามระบบ' }[label]}</span>
              </label>
            ))}
          </div>
          {preference === 'system' && (
            <p className="appearance-system-status">ธีมระบบ: {resolvedTheme === 'dark' ? 'มืด' : 'สว่าง'}</p>
          )}
        </fieldset>
      </section>

      <section className="dash-panel" aria-labelledby="font-size-title">
        <header><h2 id="font-size-title">ขนาดตัวอักษร</h2></header>
        <fieldset className="appearance-fieldset">
          <legend className="sr-only">เลือกขนาดตัวอักษร</legend>
          <div className="font-size-slider-wrap">
            <div className="font-size-slider-labels" aria-hidden="true">
              <span>เล็ก</span><span>กลาง</span><span>ใหญ่</span>
            </div>
            <input
              className="font-size-slider"
              type="range"
              min="0"
              max="2"
              step="1"
              value={{ small: 0, medium: 1, large: 2 }[fontSize]}
              onChange={(event) => changeFontSize(['small', 'medium', 'large'][Number(event.target.value)])}
              aria-label="ขนาดตัวอักษร"
            />
            <output className="font-size-slider-value">ขนาดปัจจุบัน: {{ small: 'เล็ก', medium: 'กลาง', large: 'ใหญ่' }[fontSize]}</output>
          </div>
        </fieldset>
      </section>

    </div>
  )
}

const categories = [
  { to: '/settings/appearance', title: 'การแสดงผล', description: 'ธีมและขนาดตัวอักษร', Icon: Monitor },
  { to: '/settings/security', title: 'บัญชีและความปลอดภัย', description: 'รหัสผ่านและความปลอดภัย', Icon: Shield },
  { to: '/settings/notifications', title: 'การแจ้งเตือน', description: 'จัดการการรับแจ้งเตือนจากระบบ', Icon: Bell },
]

function SettingsMenu() {
  const { isSuperadmin } = useAuth()
  return (
    <nav className="dash-panel settings-menu" aria-label="หมวดการตั้งค่า">
      {categories.filter((category) => !isSuperadmin || category.to !== '/settings/notifications').map((category) => <SettingsLink key={category.to} {...category} title={category.title} description={category.description} />)}
    </nav>
  )
}

const settingsBack = { to: '/settings', label: 'กลับหน้าการตั้งค่า' }
const securityBack = { to: '/settings/security', label: 'กลับหน้าบัญชีและความปลอดภัย' }
const sections = {
  home: { title: 'การตั้งค่า', Content: SettingsMenu },
  appearance: { title: 'การแสดงผล', Content: AppearanceSettings, backLink: settingsBack },
  security: { title: 'บัญชีและความปลอดภัย', Content: AccountSecurity, backLink: settingsBack },
  notifications: { title: 'การแจ้งเตือน', Content: NotificationSettings, backLink: settingsBack },
  password: { title: 'เปลี่ยนรหัสผ่าน', Content: ChangePassword, backLink: securityBack },
}

export default function SettingPage({ section }) {
  const { title, Content, backLink } = sections[section]
  const isMobile = useMediaQuery('(max-width: 760px)')

  return (
    <AppShell activePage="settings" title={title} backLink={backLink}>
      {backLink && !isMobile && (
        <Link className="settings-back" to={backLink.to}>
          <ChevronLeft size={16} aria-hidden="true" /> {backLink.label}
        </Link>
      )}
      <Content />
    </AppShell>
  )
}
