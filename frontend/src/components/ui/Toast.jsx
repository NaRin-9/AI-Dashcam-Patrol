import UiButton from '@/components/ui/Button'
import { useEffect } from 'react'
import { X } from 'lucide-react'
import './toast.css'

export default function Toast({ title = 'แจ้งเตือนใหม่', message, onClose }) {
  useEffect(() => {
    const timer = window.setTimeout(onClose, 6000)
    return () => window.clearTimeout(timer)
  }, [onClose])

  return (
    <div className="shared-toast" role="status" aria-live="polite">
      <div className="shared-toast-content">
        <strong>{title}</strong>
        <span>{message}</span>
      </div>
      <UiButton unstyled type="button" className="shared-toast-close" aria-label="ปิดการแจ้งเตือน" onClick={onClose}>
        <X size={17} aria-hidden="true" />
      </UiButton>
    </div>
  )
}
