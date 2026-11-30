import { useEffect, useState } from 'react'
import { Modal, Spin } from 'antd'
import { getVideoPlaybackUrl } from '@/services/api'

export default function VideoPlayer({ video, onClose }) {
  const [source, setSource] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    const request = new AbortController()
    getVideoPlaybackUrl(video.id, request.signal)
      .then((url) => {
        if (!request.signal.aborted) setSource(url)
      })
      .catch(() => {
        if (!request.signal.aborted) setError('เปิดวิดีโอไม่สำเร็จ กรุณาปิดแล้วลองเปิดใหม่')
      })
    return () => request.abort()
  }, [video.id])

  return (
    <Modal
      className="video-player"
      title={<span className="video-player-title">{video.name}</span>}
      open
      centered
      width={880}
      footer={null}
      onCancel={onClose}
    >
      {error ? (
        <p className="video-player-error" role="alert">{error}</p>
      ) : source ? (
        <video
          src={source}
          controls
          playsInline
          preload="metadata"
          aria-label={video.name}
          onError={(event) => {
            const code = event.currentTarget.error?.code
            setError(code === 3 || code === 4
              ? 'เปิดวิดีโอนี้ไม่ได้ ไฟล์อาจหายไปหรือเบราว์เซอร์ไม่รองรับรูปแบบวิดีโอนี้'
              : 'โหลดวิดีโอไม่สำเร็จ กรุณาปิดแล้วลองเปิดใหม่')
          }}
        />
      ) : (
        <div className="video-player-loading" role="status"><Spin /> กำลังเปิดวิดีโอ…</div>
      )}
    </Modal>
  )
}
