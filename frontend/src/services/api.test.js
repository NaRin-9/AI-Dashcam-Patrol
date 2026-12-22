import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { apiGet, apiPost, apiStream, consumeStream, uploadVideo, getVideoPlaybackUrl, setAccessToken, clearAccessToken } from './api'

const response = (status, body = {}) => ({ status, ok: status >= 200 && status < 300, json: vi.fn().mockResolvedValue(body) })

beforeEach(() => { clearAccessToken(); globalThis.fetch = vi.fn() })
afterEach(() => { clearAccessToken(); vi.restoreAllMocks(); vi.useRealTimers() })

describe('JSON requests', () => {
  it('passes an abort signal to fetch', async () => {
    const controller = new AbortController()
    fetch.mockResolvedValue(response(200, { ok: true }))
    await apiGet('/items', { signal: controller.signal })
    expect(fetch).toHaveBeenCalledWith('/api/items', expect.objectContaining({ signal: controller.signal }))
  })
  it('sends bearer token and refresh cookie for GET and POST', async () => {
    setAccessToken('access')
    fetch.mockResolvedValue(response(200, { ok: true }))
    await apiGet('/items')
    await apiPost('/items', { name: 'a' })
    expect(fetch).toHaveBeenNthCalledWith(1, '/api/items', expect.objectContaining({ credentials: 'include', headers: { Authorization: 'Bearer access' } }))
    expect(fetch).toHaveBeenNthCalledWith(2, '/api/items', expect.objectContaining({ method: 'POST', credentials: 'include', body: '{"name":"a"}', headers: { Authorization: 'Bearer access', 'Content-Type': 'application/json' } }))
  })

  it.each([['apiGet', () => apiGet('/items')], ['apiPost', () => apiPost('/items', { x: 1 })]])('%s refreshes on 401 and retries with new token', async (_, call) => {
    setAccessToken('old')
    fetch.mockResolvedValueOnce(response(401)).mockResolvedValueOnce(response(200, { accessToken: 'new' })).mockResolvedValueOnce(response(200, { ok: true }))
    await expect(call()).resolves.toEqual({ ok: true })
    expect(fetch).toHaveBeenNthCalledWith(2, '/api/auth/refresh', expect.objectContaining({ method: 'POST', credentials: 'include' }))
    expect(fetch.mock.calls[2][1].headers.Authorization).toBe('Bearer new')
  })

  it('deduplicates concurrent 401 token refresh requests into a single /auth/refresh call', async () => {
    setAccessToken('expired')
    let resolveRefresh
    const refreshGate = new Promise((resolve) => { resolveRefresh = resolve })

    fetch.mockImplementation((url, options) => {
      if (url === '/api/auth/refresh') {
        return refreshGate
      }
      if (options?.headers?.Authorization === 'Bearer expired') {
        return Promise.resolve(response(401, { error: 'token expired' }))
      }
      if (options?.headers?.Authorization === 'Bearer fresh-token') {
        return Promise.resolve(response(200, { url }))
      }
      return Promise.resolve(response(500))
    })

    const reqA = apiGet('/videos')
    const reqB = apiGet('/notifications')
    const reqC = apiPost('/reviews/1/decision', { decision: 'rejected' })

    await vi.waitFor(() => {
      const refreshCalls = fetch.mock.calls.filter(([url]) => url === '/api/auth/refresh')
      expect(refreshCalls).toHaveLength(1)
    })

    resolveRefresh(response(200, { accessToken: 'fresh-token' }))
    await expect(Promise.all([reqA, reqB, reqC])).resolves.toEqual([
      { url: '/api/videos' },
      { url: '/api/notifications' },
      { url: '/api/reviews/1/decision' },
    ])

    const refreshCalls = fetch.mock.calls.filter(([url]) => url === '/api/auth/refresh')
    expect(refreshCalls).toHaveLength(1)
  })

  it('reports an expired session when refresh fails', async () => {
    fetch.mockResolvedValueOnce(response(401)).mockResolvedValueOnce(response(401))
    await expect(apiGet('/items')).rejects.toMatchObject({ status: 401, message: 'Session expired' })
    expect(fetch).toHaveBeenCalledTimes(2)
  })
})

describe('stream and playback', () => {
  it('refreshes a 401 stream and preserves the signal', async () => {
    setAccessToken('old')
    const controller = new AbortController()
    const stream = response(200)
    fetch.mockImplementationOnce((_, options) => {
      expect(options).toMatchObject({ credentials: 'include', signal: controller.signal, headers: { Authorization: 'Bearer old' } })
      return Promise.resolve(response(401))
    }).mockResolvedValueOnce(response(200, { accessToken: 'new' })).mockResolvedValueOnce(stream)
    await expect(apiStream('/events', { signal: controller.signal })).resolves.toBe(stream)
    expect(fetch.mock.calls[2][1]).toMatchObject({ credentials: 'include', signal: controller.signal, headers: { Authorization: 'Bearer new' } })
  })

  it('rejects when stream refresh fails', async () => {
    fetch.mockResolvedValueOnce(response(401, { error: 'unauthorized' })).mockResolvedValueOnce(response(401))
    await expect(apiStream('/events')).rejects.toMatchObject({ status: 401 })
  })

  it('encodes both video ID and playback token', async () => {
    fetch.mockResolvedValue(response(200, { token: 'a+b/ c?' }))
    await expect(getVideoPlaybackUrl('id/one ?')).resolves.toBe('/api/videos/id%2Fone%20%3F/content?token=a%2Bb%2F%20c%3F')
    expect(fetch.mock.calls[0][0]).toBe('/api/videos/id%2Fone%20%3F/playback')
  })

  it('consumeStream reassembles split chunks, skips comment heartbeats, joins multi-line data and stops on abort', async () => {
    const encoder = new TextEncoder()
    const chunks = [
      ': ping heartbeat\n\n',
      'id: evt-1\nevent: notification\ndata: {"part":',
      '"assembled"}\n\nid: evt-2\ndata: line-one\ndata: line-two\r\n\r\n',
    ]
    let index = 0
    const body = {
      getReader: () => ({
        read: async () => index < chunks.length
          ? { value: encoder.encode(chunks[index++]), done: false }
          : { value: undefined, done: true },
      }),
    }
    fetch.mockResolvedValue({ status: 200, ok: true, body })
    const controller = new AbortController()
    const onOpen = vi.fn()
    const events = []
    await consumeStream('/notifications/stream', controller.signal, (evt) => events.push(evt), onOpen)
    expect(onOpen).toHaveBeenCalledOnce()
    expect(events).toEqual([
      { id: 'evt-1', type: 'notification', data: '{"part":"assembled"}' },
      { id: 'evt-2', type: 'message', data: 'line-one\nline-two' },
    ])
  })

  it('consumeStream throws when response body is missing and skips reading when signal is already aborted', async () => {
    const controller = new AbortController()
    fetch.mockResolvedValueOnce({ status: 200, ok: true, body: null })
    await expect(consumeStream('/notifications/stream', controller.signal, vi.fn())).rejects.toThrow('SSE stream is unavailable')

    const aborted = new AbortController()
    aborted.abort()
    const getReader = vi.fn()
    const onOpen = vi.fn()
    fetch.mockResolvedValueOnce({ status: 200, ok: true, body: { getReader } })
    await consumeStream('/notifications/stream', aborted.signal, vi.fn(), onOpen)
    expect(onOpen).not.toHaveBeenCalled()
    expect(getReader).not.toHaveBeenCalled()
  })
})

describe('uploadVideo', () => {
  let requests
  beforeEach(() => {
    requests = []
    globalThis.XMLHttpRequest = class {
      constructor() { this.upload = {}; this.headers = {}; requests.push(this) }
      open(method, url) { this.method = method; this.url = url }
      setRequestHeader(name, value) { this.headers[name] = value }
      send(body) { this.body = body }
      abort() { this.onabort?.(); this.onloadend?.() }
      finish(status, body) { this.status = status; this.response = body; this.onload?.(); this.onloadend?.() }
    }
  })

  it('sends credentials, form fields and progress', async () => {
    setAccessToken('access')
    const progress = vi.fn()
    const file = new File(['video'], 'clip.mp4')
    const result = uploadVideo(file, progress, { displayName: 'my clip' })
    const request = requests[0]
    expect(request).toMatchObject({ method: 'POST', url: '/api/videos', withCredentials: true, headers: { Authorization: 'Bearer access' } })
    expect(request.body.get('video')).toBe(file)
    expect(request.body.get('display_name')).toBe('my clip')
    request.upload.onprogress({ lengthComputable: true, loaded: 1, total: 2 })
    request.upload.onload()
    request.finish(201, { id: 1 })
    await expect(result).resolves.toEqual({ id: 1 })
    expect(progress.mock.calls).toEqual([[50], [100]])
  })

  it('refreshes and retries a 401 upload', async () => {
    setAccessToken('old')
    const progress = vi.fn()
    fetch.mockResolvedValue(response(200, { accessToken: 'new' }))
    const result = uploadVideo(new File(['x'], 'a.mp4'), progress)
    requests[0].finish(401, { error: 'expired' })
    await vi.waitFor(() => expect(requests).toHaveLength(2))
    expect(requests[1].headers.Authorization).toBe('Bearer new')
    requests[1].finish(201, { id: 2 })
    await expect(result).resolves.toEqual({ id: 2 })
    expect(progress).toHaveBeenCalledWith(0)
  })

  it('rejects when upload refresh fails', async () => {
    fetch.mockResolvedValue(response(401))
    const result = uploadVideo(new File(['x'], 'a.mp4'), vi.fn())
    requests[0].finish(401, {})
    await expect(result).rejects.toThrow('กรุณาเข้าสู่ระบบใหม่')
    expect(requests).toHaveLength(1)
  })

  it('cancels on caller abort', async () => {
    const controller = new AbortController()
    const result = uploadVideo(new File(['x'], 'a.mp4'), vi.fn(), { signal: controller.signal })
    controller.abort(new Error('cancelled'))
    await expect(result).rejects.toThrow('cancelled')
  })

  it('aborts and reports an idle upload timeout', async () => {
    vi.useFakeTimers()
    const result = uploadVideo(new File(['x'], 'a.mp4'), vi.fn())
    const rejection = expect(result).rejects.toMatchObject({ code: 'UPLOAD_IDLE_TIMEOUT', message: expect.stringContaining('การอัปโหลดหยุดตอบสนอง') })
    await vi.advanceTimersByTimeAsync(90_000)
    await rejection
  })
})
