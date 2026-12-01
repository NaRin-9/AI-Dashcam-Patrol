import { useEffect, useState } from 'react'
import { Dropdown } from 'antd'
import { EllipsisVertical, Play } from 'lucide-react'
import Icon from '@/components/ui/UserIcon'
import AppShell from '@/components/layout/app-shell/AppShell'
import { showConfirm } from '@/components/ui/ConfirmDialog'
import { apiDelete, apiGet } from '@/services/api'
import VideoUpload from './components/VideoUpload'
import VideoPlayer from './components/VideoPlayer'
import './my-videos.css'

const statusLabels = {
  queued: 'รอประมวลผล',
  processing: 'กำลังประมวลผล',
  processed: 'ประมวลผลแล้ว',
  failed: 'ประมวลผลไม่สำเร็จ',
}

const uploadTime = new Intl.DateTimeFormat('th-TH', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Bangkok',
})

export default function MyVideosPage() {
  const [query, setQuery] = useState('')
  const [selectedVideo, setSelectedVideo] = useState(null)
  const [result, setResult] = useState({ videos: [], error: false, version: -1 })
  const [requestVersion, setRequestVersion] = useState(0)
  const loading = requestVersion !== result.version
  const refresh = () => setRequestVersion((version) => version + 1)

  useEffect(() => {
    const request = new AbortController()
    apiGet('/videos', { signal: request.signal })
      .then(({ videos }) => {
        if (!request.signal.aborted) setResult({ videos, error: false, version: requestVersion })
      })
      .catch(() => {
        if (!request.signal.aborted) setResult((current) => ({ ...current, error: true, version: requestVersion }))
      })
    return () => request.abort()
  }, [requestVersion])

  const term = query.trim().toLowerCase()
  const visible = result.videos.filter((video) => video.name.toLowerCase().includes(term))

  function confirmRemove(video) {
    showConfirm({
      title: 'ลบวิดีโอออกจากรายการ?',
      content: <>“{video.name}” จะถูกนำออกจากรายการวิดีโอของคุณ ข้อมูลตรวจจับเดิมจะยังถูกเก็บไว้</>,
      okText: 'ลบออกจากรายการ',
      onConfirm: async () => {
        await apiDelete(`/videos/${encodeURIComponent(video.id)}`)
        refresh()
        setResult((current) => ({ ...current, videos: current.videos.filter((item) => item.id !== video.id) }))
      },
    })
  }

  return (
    <AppShell
      activePage="videos"
      title="วิดีโอของฉัน"
      query={query}
      onQueryChange={setQuery}
    >
      <div className="dash-grid my-videos-grid">
        <section className="dash-panel my-videos" aria-label="สถานะวิดีโอ" aria-busy={loading}>
        <header>
          <h2>สถานะการประมวลผล</h2>
          <VideoUpload onUploaded={refresh} />
        </header>
        {loading && <p className="dash-empty" role="status">กำลังโหลดสถานะวิดีโอ…</p>}
        {!loading && result.error && <p className="dash-empty" role="alert">โหลดรายการวิดีโอไม่สำเร็จ กรุณาลองโหลดหน้าใหม่</p>}
        {!loading && !result.error && !visible.length && (
          <p className="dash-empty">{term ? 'ไม่พบวิดีโอที่ตรงกับชื่อไฟล์นี้' : 'ยังไม่มีวิดีโอที่อัปโหลด'}</p>
        )}
        {visible.length > 0 && <ul className="my-videos-list">
          {visible.map((video) => (
            <li key={video.id}>
              <span className="my-videos-icon"><Icon name="video" /></span>
              <div className="my-videos-file">
                <strong>{video.name}</strong>
                <small>
                  <time dateTime={video.createdAt}>{uploadTime.format(new Date(video.createdAt))}</time>
                  {' · '}{(video.sizeBytes / (1024 * 1024)).toLocaleString('th-TH', { maximumFractionDigits: 1 })} MB
                </small>
              </div>
              <div className="my-videos-row-actions">
                <span className="my-videos-status" data-status={video.status}>
                  {statusLabels[video.status] ?? 'ไม่ทราบสถานะ'}
                </span>
                <button
                  type="button"
                  className="my-videos-play"
                  aria-label={`ดูวิดีโอ ${video.name}`}
                  aria-haspopup="dialog"
                  onClick={() => setSelectedVideo(video)}
                >
                  <Play size={16} aria-hidden="true" /> ดูวิดีโอ
                </button>
                <Dropdown
                  trigger={['click']}
                  placement="bottomRight"
                  menu={{
                    items: [{ key: 'remove', label: 'ลบออกจากรายการ', danger: true }],
                    onClick: () => confirmRemove(video),
                  }}
                >
                  <button type="button" className="my-videos-row-action" aria-label={`จัดการวิดีโอ ${video.name}`} aria-haspopup="menu">
                    <EllipsisVertical size={20} aria-hidden="true" />
                  </button>
                </Dropdown>
              </div>
            </li>
          ))}
        </ul>}
        {selectedVideo && <VideoPlayer key={selectedVideo.id} video={selectedVideo} onClose={() => setSelectedVideo(null)} />}
        </section>
      </div>
    </AppShell>
  )
}
