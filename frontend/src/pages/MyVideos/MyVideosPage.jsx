import UiButton from '@/components/ui/Button'
import { useEffect, useState } from 'react'
import { Dropdown, Input, message, Modal } from 'antd'
import { EllipsisVertical, Play } from 'lucide-react'
import Icon from '@/components/ui/UserIcon'
import AppShell from '@/components/layout/app-shell/AppShell'
import { showConfirm } from '@/components/ui/ConfirmDialog'
import { useAuth } from '@/contexts/AuthContext'
import { useSearchParams } from '@/routes/router'
import { apiDelete, apiGet, apiPut } from '@/services/api'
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
  const { user, isAdmin } = useAuth()
  const [query, setQuery] = useState('')
  const [selectedVideoId, setSelectedVideoId] = useState(null)
  const [searchParams, setSearchParams] = useSearchParams()
  const linkedVideoId = searchParams.get('video')
  const [renameVideo, setRenameVideo] = useState(null)
  const [renameValue, setRenameValue] = useState('')
  const [renameSaving, setRenameSaving] = useState(false)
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
  const visible = result.videos.filter((video) => video.name.toLowerCase().includes(term) || (isAdmin && video.uploaderName?.toLowerCase().includes(term)))
  const linkedVideo = result.videos.find((video) => video.id === linkedVideoId)
  const selectedVideo = result.videos.find((video) => video.id === (selectedVideoId ?? linkedVideoId))
  const linkedVideoMissing = linkedVideoId && !linkedVideo && !loading && !result.error

  useEffect(() => {
    if (!loading && linkedVideoId) document.getElementById(`video-${linkedVideoId}`)?.scrollIntoView({ block: 'nearest' })
  }, [linkedVideoId, loading])

  function closePlayer() {
    setSelectedVideoId(null)
    if (linkedVideoId) {
      const next = new URLSearchParams(searchParams)
      next.delete('video')
      setSearchParams(next, { replace: true })
    }
  }

  function confirmRemove(video) {
    showConfirm({
      title: 'ลบวิดีโอออกจากรายการ?',
      content: <>“{video.name}” และเฟรมรอตรวจจะถูกซ่อนทันที เมื่อครบ 60 วัน ระบบจะลบวิดีโอต้นฉบับและภาพที่ไม่ได้ยืนยัน โดยเก็บภาพหลักฐานของเคสที่ยืนยันแล้วและรูปหลังแก้ไขไว้</>,
      okText: 'ลบออกจากรายการ',
      errorMessage: 'ลบวิดีโอไม่สำเร็จ',
      onConfirm: async () => {
        await apiDelete(`/videos/${encodeURIComponent(video.id)}`)
        refresh()
        setResult((current) => ({ ...current, videos: current.videos.filter((item) => item.id !== video.id) }))
      },
    })
  }

  function openRename(video) {
    setRenameVideo(video)
    setRenameValue(video.name)
  }

  async function saveRename() {
    const name = renameValue.trim()
    if (!name) {
      message.error('กรุณาระบุชื่อวิดีโอ')
      return
    }

    if (name === renameVideo.name) {
      setRenameVideo(null)
      return
    }

    setRenameSaving(true)
    try {
      const response = await apiPut(`/videos/${encodeURIComponent(renameVideo.id)}`, { name })
      const updatedName = response.video?.name ?? name
      setResult((current) => ({
        ...current,
        videos: current.videos.map((item) => item.id === renameVideo.id ? { ...item, name: updatedName } : item),
      }))
      setRenameVideo(null)
      message.success('เปลี่ยนชื่อวิดีโอแล้ว')
    } catch (error) {
      message.error(error?.message || 'เปลี่ยนชื่อวิดีโอไม่สำเร็จ')
    } finally {
      setRenameSaving(false)
    }
  }

  return (
    <AppShell
      activePage="videos"
      title={isAdmin ? 'จัดการวิดีโอทั้งหมด' : 'วิดีโอสำรวจ'}
      query={query}
      onQueryChange={setQuery}
    >
      <div className="dash-grid my-videos-grid">
        <section className="dash-panel my-videos" aria-label="สถานะวิดีโอ" aria-busy={loading}>
          <header>
            <h2>{isAdmin ? 'สถานะการประมวลผลวิดีโอทั้งหมด' : 'สถานะการประมวลผล'}</h2>
            <VideoUpload onUploaded={refresh} userId={user?.id} />
          </header>
          {loading && <p className="dash-empty" role="status">กำลังโหลดสถานะวิดีโอ…</p>}
          {!loading && result.error && (
            <p className="dash-empty" role="alert">
              โหลดรายการวิดีโอไม่สำเร็จ{' '}
              <UiButton unstyled type="button" onClick={refresh}>ลองอีกครั้ง</UiButton>
            </p>
          )}
          {linkedVideoMissing && <p className="dash-empty" role="status">ไม่พบวิดีโอจากการแจ้งเตือนนี้</p>}
          {!loading && !result.error && !visible.length && (
            <p className="dash-empty">{term ? 'ไม่พบวิดีโอที่ตรงกับชื่อไฟล์นี้' : 'ยังไม่มีวิดีโอที่อัปโหลด'}</p>
          )}
          {visible.length > 0 && <ul className="my-videos-list">
            {visible.map((video) => (
              <li key={video.id} id={`video-${video.id}`} className={linkedVideoId === video.id ? 'my-videos-linked' : undefined}>
                <span className="my-videos-icon"><Icon name="video" /></span>
                <div className="my-videos-file">
                  <strong>{video.name}</strong>
                  <small>
                    <time dateTime={video.createdAt}>{uploadTime.format(new Date(video.createdAt))}</time>
                    {' · '}{(video.sizeBytes / (1024 * 1024)).toLocaleString('th-TH', { maximumFractionDigits: 1 })} MB
                    {(isAdmin || video.uploadedBy !== user?.id) && video.uploaderName && <> · อัปโหลดโดย {video.uploaderName}</>}
                  </small>
                </div>
                <div className="my-videos-row-actions">
                  <span className="my-videos-status" data-status={video.status}>
                    {statusLabels[video.status] ?? 'ไม่ทราบสถานะ'}
                  </span>
                  <UiButton unstyled
                    type="button"
                    className="my-videos-play"
                    aria-label={`ดูวิดีโอ ${video.name}`}
                    aria-haspopup="dialog"
                    onClick={() => setSelectedVideoId(video.id)}
                  >
                    <Play size={16} aria-hidden="true" /> ดูวิดีโอ
                  </UiButton>
                  {video.uploadedBy === user?.id ? (
                    <Dropdown
                      trigger={['click']}
                      placement="bottomRight"
                      menu={{
                        items: [
                          { key: 'rename', label: 'เปลี่ยนชื่อวิดีโอ' },
                          { key: 'remove', label: 'ลบออกจากรายการ', danger: true },
                        ],
                        onClick: ({ key }) => (key === 'rename' ? openRename(video) : confirmRemove(video)),
                      }}
                    >
                      <UiButton
                        unstyled
                        type="button"
                        className="my-videos-row-action"
                        aria-label={`จัดการวิดีโอ ${video.name}`}
                        aria-haspopup="menu"
                      >
                        <EllipsisVertical size={20} aria-hidden="true" />
                      </UiButton>
                    </Dropdown>
                    ) : (
                     <span className="my-videos-row-action-spacer" aria-hidden="true" /> )
                }
                </div>
              </li>
            ))}
          </ul>}
          <Modal
            title="เปลี่ยนชื่อวิดีโอ"
            open={Boolean(renameVideo)}
            centered
            okText="บันทึก"
            cancelText="ยกเลิก"
            confirmLoading={renameSaving}
            onOk={saveRename}
            onCancel={() => !renameSaving && setRenameVideo(null)}
          >
            <div className="video-rename-field">
              <label htmlFor="rename-video-input">ชื่อวิดีโอ</label>
              <Input
                id="rename-video-input"
                value={renameValue}
                maxLength={255}
                showCount
                autoFocus
                onChange={(event) => setRenameValue(event.target.value)}
                onPressEnter={saveRename}
              />
            </div>
          </Modal>
          {selectedVideo && <VideoPlayer key={selectedVideo.id} video={selectedVideo} onClose={closePlayer} />}
        </section>
      </div>
    </AppShell>
  )
}
