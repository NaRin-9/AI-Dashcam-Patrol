import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { useAuth } from './AuthContext'
import { apiGet, apiPut, apiStream } from '@/services/api'
import { riskLabels } from '@/utils/risk-case-format'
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

async function consumeStream(signal, onEvent) {
  const response = await apiStream('/notifications/stream', { signal })
  if (!response.body) throw new Error('SSE stream is unavailable')
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  while (!signal.aborted) {
    const { value, done } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const frames = buffer.split(/\r?\n\r?\n/)
    buffer = frames.pop() || ''
    for (const frame of frames) {
      const lines = frame.split(/\r?\n/)
      const event = { id: '', type: 'message', data: [] }
      for (const line of lines) {
        if (line.startsWith('id:')) event.id = line.slice(3).trim()
        if (line.startsWith('event:')) event.type = line.slice(6).trim()
        if (line.startsWith('data:')) event.data.push(line.slice(5).trim())
      }
      if (event.data.length) onEvent({ ...event, data: event.data.join('\n') })
    }
  }
}

export function NotificationProvider({ children }) {
  const { user, isAuthenticated } = useAuth()
  const userId = user?.id
  const [unreadCount, setUnreadCount] = useState(0)
  const [toast, setToast] = useState(null)
  const knownIds = useRef(null)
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
    const [surveyResult, videosResult] = await Promise.allSettled([apiGet('/live-map'), apiGet('/videos')])
    if (surveyResult.status !== 'fulfilled' || videosResult.status !== 'fulfilled') return

    const items = getItems(surveyResult.value, videosResult.value?.videos ?? [])
    const ids = new Set(items.map((item) => item.id))
    const readIds = readIdsFor(userId)
    setUnreadCount([...ids].filter((id) => !readIds.has(id)).length)

    if (knownIds.current) {
      const newItem = items
        .filter((item) => !knownIds.current.has(item.id) && showNotification(item.id))
        .sort((a, b) => b.timeMs - a.timeMs)[0]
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
    if (typeof id !== 'string' || !id || knownIds.current?.has(id)) return
    knownIds.current ??= new Set()
    knownIds.current.add(id)
    if (!readIdsFor(userId).has(id)) setUnreadCount((current) => current + 1)
    if (!showNotification(id)) return
    setToast({
      title: 'มีแจ้งเตือนใหม่',
      message: [notification.title, notification.message].filter(Boolean).join(' · '),
    })
  }, [showNotification, userId])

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
        await refresh()
        if (!active) return
        await consumeStream(controller.signal, handleEvent)
      } catch (error) {
        if (!active) return
        if (error?.status === 404) return
      }
      if (active && !controller.signal.aborted) reconnectTimer = window.setTimeout(connect, 3000)
    }
    connect()
    const syncReadState = () => refresh()
    window.addEventListener('storage', syncReadState)
    window.addEventListener('notifications-read', syncReadState)
    return () => {
      active = false
      controller.abort()
      window.clearTimeout(reconnectTimer)
      window.removeEventListener('storage', syncReadState)
      window.removeEventListener('notifications-read', syncReadState)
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
