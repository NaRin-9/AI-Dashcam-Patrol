// จุดเดียวที่ frontend ใช้เรียก backend
// ตั้งค่า URL ได้ในไฟล์ .env (ดู .env.example) ถ้าไม่ตั้ง จะเรียก /api ผ่าน proxy ของ Vite
const BASE_URL = import.meta.env.VITE_API_URL || '/api'
const videoUploadIdleMs = 90_000

// เก็บ access token ใน memory เท่านั้น (ไม่เก็บใน localStorage เพื่อความปลอดภัย)
let accessToken = null
let inflightRefresh = null

export function setAccessToken(token) {
  accessToken = token
}

export function getAccessToken() {
  return accessToken
}

export function clearAccessToken() {
  accessToken = null
}

class ApiError extends Error {
  constructor(status, body) {
    super(body?.error || `Request failed: ${status}`)
    this.status = status
    this.body = body
  }
}

async function tryRefresh(signal) {
  if (signal?.aborted) return false
  if (!inflightRefresh) {
    inflightRefresh = (async () => {
      try {
        const res = await fetch(`${BASE_URL}/auth/refresh`, {
          method: 'POST',
          credentials: 'include',
        })
        if (!res.ok) return false
        const data = await res.json()
        accessToken = data.accessToken
        return true
      } catch {
        return false
      } finally {
        inflightRefresh = null
      }
    })()
  }
  if (!signal) return inflightRefresh
  return Promise.race([
    inflightRefresh,
    new Promise((resolve) => {
      signal.addEventListener('abort', () => resolve(false), { once: true })
    }),
  ])
}

async function apiFetch(path, options = {}) {
  const headers = { ...options.headers }

  if (accessToken) {
    headers['Authorization'] = `Bearer ${accessToken}`
  }

  if (options.body && typeof options.body === 'string') {
    headers['Content-Type'] = 'application/json'
  }

  const res = await fetch(`${BASE_URL}${path}`, {
    ...options,
    headers,
    credentials: 'include', // สำคัญสำหรับ cookie (refresh token)
  })

  // ข้ามการ refresh token ถ้าเป็น auth endpoint (login, refresh)
  const isAuthEndpoint = path.includes('/auth/login') || path.includes('/auth/refresh')

  // ถ้าได้ 401 และไม่ใช่ auth endpoint ให้ลอง refresh token
  if (res.status === 401 && !isAuthEndpoint) {
    const refreshed = await tryRefresh()
    if (refreshed) {
      headers['Authorization'] = `Bearer ${accessToken}`
      const retryRes = await fetch(`${BASE_URL}${path}`, {
        ...options,
        headers,
        credentials: 'include',
      })
      if (!retryRes.ok) {
        const body = await retryRes.json().catch(() => ({ error: 'Unknown error' }))
        throw new ApiError(retryRes.status, body)
      }
      return retryRes.json()
    }
    throw new ApiError(401, { error: 'Session expired' })
  }

  if (!res.ok) {
    const body = await res.json().catch(() => ({ error: 'Unknown error' }))
    throw new ApiError(res.status, body)
  }

  return res.json()
}

// Keep existing exports working
export async function apiGet(path, { signal } = {}) {
  return apiFetch(path, { signal })
}

export async function apiStream(path, { signal } = {}) {
  const headers = {}
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`
  let res = await fetch(`${BASE_URL}${path}`, { headers, credentials: 'include', signal })
  if (res.status === 401 && await tryRefresh()) {
    headers.Authorization = `Bearer ${accessToken}`
    res = await fetch(`${BASE_URL}${path}`, { headers, credentials: 'include', signal })
  }
  if (!res.ok) throw new ApiError(res.status, await res.json().catch(() => ({ error: 'เชื่อมต่อการแจ้งเตือนไม่สำเร็จ' })))
  return res
}

export async function apiPost(path, body) {
  return apiFetch(path, {
    method: 'POST',
    body: body ? JSON.stringify(body) : undefined,
  })
}

export async function apiPut(path, body) {
  return apiFetch(path, {
    method: 'PUT',
    body: JSON.stringify(body),
  })
}

export async function apiPutWithProgress(path, body, onProgress) {
  function send() {
    return new Promise((resolve, reject) => {
      const request = new XMLHttpRequest()
      request.open('PUT', `${BASE_URL}${path}`)
      request.withCredentials = true
      request.responseType = 'json'
      request.setRequestHeader('Content-Type', 'application/json')
      if (accessToken) request.setRequestHeader('Authorization', `Bearer ${accessToken}`)
      request.upload.onprogress = (event) => {
        if (event.lengthComputable) onProgress(Math.min(99, Math.floor(event.loaded / event.total * 100)))
      }
      request.onload = () => {
        if (request.status >= 200 && request.status < 300) resolve(request.response)
        else reject(new ApiError(request.status, request.response ?? { error: 'อัปโหลดไม่สำเร็จ' }))
      }
      request.onerror = () => reject(new Error('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ กรุณาลองอีกครั้ง'))
      request.send(JSON.stringify(body))
    })
  }

  try {
    return await send()
  } catch (error) {
    if (error.status !== 401 || !await tryRefresh()) throw error
    onProgress(0)
    return send()
  }
}

export async function apiPutForm(path, form) {
  return apiFetch(path, { method: 'PUT', body: form })
}

export async function apiDelete(path) {
  return apiFetch(path, { method: 'DELETE' })
}

export async function getVideoPlaybackUrl(id, signal) {
  const path = `/videos/${encodeURIComponent(id)}`
  const { token } = await apiGet(`${path}/playback`, { signal })
  return `${BASE_URL}${path}/content?token=${encodeURIComponent(token)}`
}

export async function uploadVideo(file, onProgress, { signal, displayName } = {}) {
  const form = new FormData()
  form.append('video', file)
  if (displayName !== undefined) form.append('display_name', displayName)

  function send() {
    return new Promise((resolve, reject) => {
      signal?.throwIfAborted()
      const request = new XMLHttpRequest()
      request.open('POST', `${BASE_URL}/videos`)
      request.withCredentials = true
      request.responseType = 'json'
      if (accessToken) request.setRequestHeader('Authorization', `Bearer ${accessToken}`)
      let idleTimer
      const resetIdleTimer = () => {
        clearTimeout(idleTimer)
        idleTimer = setTimeout(() => request.abort(), videoUploadIdleMs)
      }
      request.upload.onprogress = (event) => {
        resetIdleTimer()
        if (event.lengthComputable) onProgress(Math.floor(event.loaded / event.total * 100))
      }
      request.upload.onload = () => {
        resetIdleTimer()
        onProgress(100)
      }
      request.onload = () => {
        if (request.status === 201) resolve(request.response)
        else reject(new ApiError(request.status, request.response ?? { error: 'อัปโหลดไม่สำเร็จ' }))
      }
      request.onerror = () => reject(new Error('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ กรุณาลองอีกครั้ง'))
      request.onabort = () => reject(signal?.aborted
        ? signal.reason
        : Object.assign(new Error('การอัปโหลดหยุดตอบสนอง กรุณาตรวจรายการวิดีโอก่อนลองอีกครั้ง'), { code: 'UPLOAD_IDLE_TIMEOUT' }))
      const abort = () => request.abort()
      request.onloadend = () => {
        clearTimeout(idleTimer)
        signal?.removeEventListener('abort', abort)
      }
      request.send(form)
      signal?.addEventListener('abort', abort, { once: true })
      resetIdleTimer()
    })
  }

  try {
    return await send()
  } catch (error) {
    if (error.status !== 401) throw error
    signal?.throwIfAborted()
    const refreshTimeout = AbortSignal.timeout(15_000)
    const refreshed = await tryRefresh(signal ? AbortSignal.any([signal, refreshTimeout]) : refreshTimeout)
    signal?.throwIfAborted()
    if (!refreshed) throw new Error('กรุณาเข้าสู่ระบบใหม่แล้วลองอีกครั้ง')
    onProgress(0)
    return send()
  }
}

// Auth-specific API calls
export const authApi = {
  login: (data) => apiPost('/auth/login', data),
  refresh: () => apiPost('/auth/refresh'),
  logout: () => apiPost('/auth/logout'),
  me: () => apiGet('/auth/me'),
}

export async function consumeStream(path, signal, onEvent, onOpen) {
  const response = await apiStream(path, { signal })
  if (!response.body) throw new Error('SSE stream is unavailable')
  if (signal.aborted) return
  onOpen?.()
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
