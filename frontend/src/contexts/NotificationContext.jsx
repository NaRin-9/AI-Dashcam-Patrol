import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { useAuth } from './AuthContext'
import { apiGet } from '@/services/api'
import { riskLabels } from '@/utils/risk-case-format'
import Toast from '@/components/ui/Toast'

const NotificationContext = createContext(null)
const readStoragePrefix = 'pea-patrol:read-notifications:'
const refreshIntervalMs = 30000

function readIdsFor(userId) {
  try {
    const value = JSON.parse(localStorage.getItem(`${readStoragePrefix}${userId || 'guest'}`) || '[]')
    return new Set(Array.isArray(value) ? value : [])
  } catch {
    return new Set()
  }
}

function getItems(surveyData, videos) {
  const riskItems = (surveyData?.cases ?? []).map((item) => {
    const level = item.riskLevel === 'touching' ? 'touching' : 'near'
    return {
      id: `risk:${item.id}`,
      title: `ตรวจพบจุดเสี่ยง ${item.id}`,
      message: riskLabels[level] || 'จุดเสี่ยงแนวสายไฟ',
      timeMs: Date.parse(item.capturedAt) || 0,
    }
  })
  const videoItems = (videos ?? []).map((video) => ({
    id: `video:${video.id}:${video.status}`,
    title: video.name,
    message: 'มีการอัปเดตสถานะวิดีโอ',
    timeMs: Date.parse(video.createdAt) || 0,
  }))
  return [...riskItems, ...videoItems]
}

export function NotificationProvider({ children }) {
  const { user, isAuthenticated } = useAuth()
  const [unreadCount, setUnreadCount] = useState(0)
  const [toast, setToast] = useState(null)
  const knownIds = useRef(null)

  const refresh = useCallback(async () => {
    if (!isAuthenticated) return
    const [surveyResult, videosResult] = await Promise.allSettled([apiGet('/live-map'), apiGet('/videos')])
    if (surveyResult.status !== 'fulfilled' || videosResult.status !== 'fulfilled') return

    const items = getItems(surveyResult.value, videosResult.value?.videos ?? [])
    const ids = new Set(items.map((item) => item.id))
    const readIds = readIdsFor(user?.id)
    setUnreadCount([...ids].filter((id) => !readIds.has(id)).length)

    if (knownIds.current) {
      const newItem = items
        .filter((item) => !knownIds.current.has(item.id))
        .sort((a, b) => b.timeMs - a.timeMs)[0]
      if (newItem) setToast({ title: 'มีแจ้งเตือนใหม่', message: `${newItem.title} · ${newItem.message}` })
    }
    knownIds.current = ids
  }, [isAuthenticated, user?.id])

  useEffect(() => {
    knownIds.current = null
    setUnreadCount(0)
    setToast(null)
    if (!isAuthenticated) return undefined
    refresh()
    const timer = window.setInterval(refresh, refreshIntervalMs)
    const syncReadState = () => refresh()
    window.addEventListener('storage', syncReadState)
    window.addEventListener('notifications-read', syncReadState)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('storage', syncReadState)
      window.removeEventListener('notifications-read', syncReadState)
    }
  }, [isAuthenticated, refresh, user?.id])

  return (
    <NotificationContext.Provider value={{ unreadCount, refresh }}>
      {children}
      {toast && <Toast message={toast.message} onClose={() => setToast(null)} />}
    </NotificationContext.Provider>
  )
}

export function useNotificationAlerts() {
  const context = useContext(NotificationContext)
  if (!context) throw new Error('useNotificationAlerts must be used within NotificationProvider')
  return context
}
