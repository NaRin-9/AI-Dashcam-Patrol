import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { useAuth } from './AuthContext'
import { apiGet, apiPut, consumeStream } from '@/services/api'
import Toast from '@/components/ui/Toast'

const NotificationContext = createContext(null)
const readStoragePrefix = 'pea-patrol:read-notifications:'
const preferencesPath = '/users/me/notification-preferences'

function isVideoUpload(id) {
  return id.startsWith('video:') && id.endsWith(':queued')
}

function readVideoUploadPreference(response) {
  if (typeof response.videoUploads !== 'boolean') {
    throw new Error('ไม่พบค่าการแจ้งเตือนวิดีโอ')
  }
  return response.videoUploads
}

function readIdsFor(userId) {
  try {
    const value = JSON.parse(localStorage.getItem(`${readStoragePrefix}${userId || 'guest'}`) || '[]')
    return new Set(Array.isArray(value) ? value : [])
  } catch {
    return new Set()
  }
}

export function NotificationProvider({ children }) {
  const { user, isAuthenticated } = useAuth()
  const userId = user?.id
  const [unreadCount, setUnreadCount] = useState(0)
  const [toast, setToast] = useState(null)
  const knownIds = useRef(null)
  const pendingRefresh = useRef(null)
  const [preferences, setPreferences] = useState(null)
  const [preferencesVersion, setPreferencesVersion] = useState(0)
  const preferencesRef = useRef(null)
  const activePreferences = preferences?.userId === userId ? preferences : null

  useEffect(() => {
    if (!userId) return undefined
    const request = new AbortController()
    apiGet(preferencesPath, { signal: request.signal })
      .then(readVideoUploadPreference)
      .then((enabled) => {
        if (request.signal.aborted) return
        const updated = { userId, enabled }
        preferencesRef.current = updated
        setPreferences(updated)
      })
      .catch(() => {
        if (!request.signal.aborted) setPreferences({ userId, error: true })
      })
    return () => request.abort()
  }, [userId, preferencesVersion])

  function retryPreferences() {
    setPreferences(null)
    setPreferencesVersion((version) => version + 1)
  }

  async function updateVideoUploadPreference(enabled) {
    const saved = await apiPut(preferencesPath, { videoUploads: enabled })
    const updated = { userId, enabled: readVideoUploadPreference(saved) }
    if (preferencesRef.current?.userId === userId) {
      preferencesRef.current = updated
      setPreferences(updated)
    }
  }

  const showNotification = useCallback((id) => {
    return !isVideoUpload(id) || (
      preferencesRef.current?.userId === userId && preferencesRef.current?.enabled === true
    )
  }, [userId])

  const refresh = useCallback(async () => {
    if (!isAuthenticated) return
    pendingRefresh.current?.abort()
    const request = new AbortController()
    pendingRefresh.current = request
    let videosResult
    try {
      videosResult = await apiGet('/notifications', { signal: request.signal })
    } catch {
      return
    }

    if (request.signal.aborted) return
    const items = videosResult.items ?? []
    const ids = new Set(items.map((item) => item.id))
    const readIds = readIdsFor(userId)
    setUnreadCount([...ids].filter((id) => !readIds.has(id)).length)

    if (knownIds.current) {
      const newItem = items
        .filter((item) => !knownIds.current.has(item.id) && showNotification(item.id))
        .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp))[0]
      if (newItem) setToast({ title: 'มีแจ้งเตือนใหม่', message: `${newItem.title} · ${newItem.message}` })
    }
    knownIds.current = ids
  }, [isAuthenticated, showNotification, userId])

  const handleEvent = useCallback((event) => {
    if (event.type !== 'notification' || !event.data) return
    let notification
    try {
      notification = JSON.parse(event.data)
    } catch {
      return
    }
    const id = event.id || notification.id
    if (typeof id !== 'string' || knownIds.current?.has(id)) return
    refresh()
    window.dispatchEvent(new CustomEvent('notification-updated', { detail: id }))
  }, [refresh])

  useEffect(() => {
    knownIds.current = null
    setUnreadCount(0)
    setToast(null)
    if (!isAuthenticated) return undefined
    const controller = new AbortController()
    let reconnectTimer
    let active = true
    const connect = async () => {
      try {
        await consumeStream('/notifications/stream', controller.signal, handleEvent, () => {
          if (!active) return
          // The server subscribes before flushing headers. Catch up after that point.
          refresh()
          window.dispatchEvent(new CustomEvent('notification-updated'))
        })
      } catch (error) {
        if (!active) return
        if (!knownIds.current) refresh()
        if (error?.status === 404) return
      }
      if (active && !controller.signal.aborted) reconnectTimer = window.setTimeout(connect, 3000)
    }
    connect()
    const syncReadState = () => refresh()
    const syncOnFocus = () => refresh()
    window.addEventListener('storage', syncReadState)
    window.addEventListener('notifications-read', syncReadState)
    window.addEventListener('focus', syncOnFocus)
    return () => {
      active = false
      pendingRefresh.current?.abort()
      controller.abort()
      window.clearTimeout(reconnectTimer)
      window.removeEventListener('storage', syncReadState)
      window.removeEventListener('notifications-read', syncReadState)
      window.removeEventListener('focus', syncOnFocus)
    }
  }, [handleEvent, isAuthenticated, refresh, userId])

  return (
    <NotificationContext.Provider value={{
      unreadCount,
      refresh,
      notificationPreferences: activePreferences,
      retryPreferences,
      updateVideoUploadPreference,
    }}>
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
