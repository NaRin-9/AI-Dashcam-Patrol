import { ChevronRight } from 'lucide-react'
import { Link } from '@/routes/router'

export default function SettingsLink({ to, title, description, Icon }) {
  return (
    <Link className="settings-menu-link" to={to}>
      <span className="settings-menu-icon"><Icon size={19} aria-hidden="true" /></span>
      <span className="settings-menu-copy">
        <strong>{title}</strong>
        <small>{description}</small>
      </span>
      <ChevronRight size={18} aria-hidden="true" />
    </Link>
  )
}
