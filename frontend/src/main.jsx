import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@/styles/global.css'
import '@/styles/auth.css'
import App from '@/app/App'

document.addEventListener('pointerdown', () => {
  document.documentElement.dataset.inputModality = 'pointer'
}, true)

document.addEventListener('keydown', (event) => {
  if (event.key === 'Tab' || event.key.startsWith('Arrow') ||
    ['Home', 'End', 'PageUp', 'PageDown'].includes(event.key)) {
    document.documentElement.dataset.inputModality = 'keyboard'
  }
}, true)

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
