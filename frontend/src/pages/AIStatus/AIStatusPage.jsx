import { useEffect, useState } from 'react'
import { Pagination } from 'antd'
import AppShell from '@/components/layout/app-shell/AppShell'
import { apiGet, consumeStream } from '@/services/api'
import Icon from '@/components/ui/UserIcon'
import { captureTime } from '@/utils/risk-case-format'
import '../MyVideos/my-videos.css'
import './ai-status.css'

const stages = {
  offline: 'ระบบวิเคราะห์ AI ออฟไลน์',
  unknown: 'เชื่อมต่อระบบ AI แล้ว กำลังรอข้อมูลสถานะ',
  loading: 'กำลังโหลดโมเดล',
  idle: 'พร้อมรับวิดีโอ',
  analyzing: 'กำลังวิเคราะห์วิดีโอ',
  reading_gps: 'กำลังอ่านพิกัดและเวลาจากภาพ',
  saving: 'กำลังบันทึกผลตรวจ',
}

function videoTime(seconds) {
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`
}

function VideoProgress({ progress }) {
  if (!Number.isFinite(progress?.percent)) {
    return (
      <div className="ai-progress">
        <div>ยังไม่มีข้อมูลเปอร์เซ็นต์จาก AI</div>
        <progress aria-label="กำลังประมวลผลวิดีโอ" />
      </div>
    )
  }
  const { frame, total, fps, percent } = progress
  return (
    <div className="ai-progress">
      <div><span>ความคืบหน้า</span><strong>{percent}%</strong></div>
      <progress aria-label="ความคืบหน้าของวิดีโอ" value={percent} max="100" />
      {total > 0 && fps > 0 && Number.isFinite(frame) && <div>
        <span>{videoTime(frame / fps)} / {videoTime(total / fps)}</span>
        <span>เฟรม {frame.toLocaleString()} / {total.toLocaleString()}</span>
      </div>}
    </div>
  )
}

function historyTime(video) {
  return video.failedAt ?? video.processedAt ?? video.createdAt
}

function ProcessingHistory({ historyTotal, latestHistoryId }) {
  const [page, setPage] = useState(1)
  const [history, setHistory] = useState(null)
  const videos = history?.videos
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const request = new AbortController()
    apiGet(`/ai/history?page=${page}`, { signal: request.signal })
      .then(result => {
        if (request.signal.aborted) return
        const lastPage = Math.max(1, Math.ceil(result.total / result.pageSize))
        if (page > lastPage) {
          setPage(lastPage)
          return
        }
        setHistory(result)
        setFailed(false)
      })
      .catch(() => {
        if (!request.signal.aborted) setFailed(true)
      })
    return () => request.abort()
  }, [page, historyTotal, latestHistoryId])

  return (
    <section className="dash-panel ai-history" aria-labelledby="ai-history-title">
      <header>
        <h2 id="ai-history-title">ประวัติการประมวลผล</h2>
        {history && <small>{history.total.toLocaleString('th-TH')} ไฟล์</small>}
      </header>
      {failed ? <p role="alert">โหลดประวัติไม่สำเร็จ กรุณาโหลดหน้าใหม่</p>
        : !videos ? <p role="status">กำลังโหลดประวัติ…</p>
        : !videos.length ? <p className="dash-empty">ยังไม่มีประวัติการประมวลผล</p>
        : <ul className="my-videos-list">
          {videos.map(video => {
            const timestamp = historyTime(video)
            return (
              <li key={video.id}>
                <span className="my-videos-icon"><Icon name="video" /></span>
                <div className="my-videos-file">
                  <strong>{video.name}</strong>
                  <small>
                    {video.failedAt ? 'ล้มเหลวเมื่อ' : video.processedAt ? 'ประมวลผลเสร็จ' : 'อัปโหลดเมื่อ'}{' '}
                    <time dateTime={timestamp}>{captureTime.format(new Date(timestamp))}</time>
                  </small>
                </div>
                <div className="my-videos-row-actions">
                  <span className="my-videos-status" data-status={video.status}>
                    {video.status === 'processed' ? 'สำเร็จ 100%' : 'ประมวลผลไม่สำเร็จ'}
                  </span>
                </div>
              </li>
            )
          })}
        </ul>}
      {history && <Pagination align="center" hideOnSinglePage showSizeChanger={false}
        current={page} total={history.total} pageSize={history.pageSize}
        onChange={next => { setHistory(null); setPage(next) }} />}
    </section>
  )
}

export default function AIStatusPage() {
  const [status, setStatus] = useState(null)
  const [error, setError] = useState(false)

  useEffect(() => {
    const request = new AbortController()
    let retry
    async function connect() {
      try {
        await consumeStream('/ai/status/stream', request.signal, event => {
          if (request.signal.aborted || event.type !== 'status') return
          setStatus(JSON.parse(event.data))
          setError(false)
        })
      } catch {
        // A disconnected stream and a normal EOF both need a fresh snapshot.
      } finally {
        if (!request.signal.aborted) {
          setError(true)
          retry = window.setTimeout(connect, 3000)
        }
      }
    }
    connect()
    return () => {
      request.abort()
      window.clearTimeout(retry)
    }
  }, [])

  return (
    <AppShell activePage="ai-status" title="สถานะ AI">
      <section className="dash-panel ai-status">
        {error ? <p role="alert">กำลังเชื่อมต่อสถานะ AI อีกครั้ง…</p>
          : !status ? <p role="status">กำลังโหลดสถานะ…</p>
          : <>
            <p className="ai-status-stage" role="status">{stages[status.stage] ?? stages.unknown}</p>
            <dl>
              {status.videoName && <div><dt>วิดีโอที่กำลังประมวลผล</dt><dd>{status.videoName}</dd></div>}
            </dl>
            {status.videoId && <VideoProgress progress={status.progress} />}
            <dl>
              {status.startedAt && <div><dt>เริ่มประมวลผล</dt><dd><time dateTime={status.startedAt}>{captureTime.format(new Date(status.startedAt))}</time></dd></div>}
              {status.device && <div><dt>อุปกรณ์ที่ใช้</dt><dd>{status.device}</dd></div>}
              <div><dt>วิดีโอที่รอในคิว</dt><dd>{status.queued} ไฟล์</dd></div>
            </dl>
          </>}
      </section>
      {Boolean(status || error) && <ProcessingHistory historyTotal={status?.historyTotal} latestHistoryId={status?.latestHistoryId} />}
    </AppShell>
  )
}
