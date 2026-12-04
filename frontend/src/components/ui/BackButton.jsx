import UiButton from '@/components/ui/Button'
import { Link } from '@/routes/router'
import UserIcon from './UserIcon'
import './back-button.css'

export default function BackButton({ to, onClick, label = 'กลับ', className = '' }) {
  const props = {
    className: `shared-back-button ${className}`.trim(),
    'aria-label': label,
    onClick,
  }

  return to
    ? <Link {...props} to={to}><UserIcon name="back" size={22} /></Link>
    : <UiButton unstyled {...props} type="button"><UserIcon name="back" size={22} /></UiButton>
}
