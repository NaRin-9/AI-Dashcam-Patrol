import { useEffect, useState } from 'react'
import AppShell from '@/components/layout/app-shell/AppShell'
import UiButton from '@/components/ui/Button'
import { apiGet } from '@/services/api'
import { captureTime } from '@/utils/risk-case-format'
import './ai-status.css'

const stages = {
  offline: 'Worker ออฟไลน์',
  unknown: 'Worker เชื่อมต่อแล้ว กำลังรอข้อมูลสถานะ',
  loading: 'กำลังโหลดโมเดล',
  idle: 'พร้อมรับวิดีโอ',
  analyzing: 'กำลังวิเคราะห์วิดีโอ',
  reading_gps: 'กำลังอ่านพิกัดและเวลาจากภาพ',
  saving: 'กำลังบันทึกผลตรวจ',
}

export default function AIStatusPage() {
  const [status, setStatus] = useState(null)
  const [error, setError] = useState(false)
  const [refreshCount, setRefreshCount] = useState(0)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const request = new AbortController()
    async function refresh() {
      try {
        const data = await apiGet('/ai/status', { signal: request.signal })
        if (!request.signal.aborted) {
          setStatus(data)
          setError(false)
        }
      } catch {
        if (!request.signal.aborted) setError(true)
      } finally {
        if (!request.signal.aborted) setLoading(false)
      }
    }
    refresh()
    return () => request.abort()
  }, [refreshCount])

  function refreshStatus() {
    setLoading(true)
    setError(false)
    setRefreshCount(count => count + 1)
  }

  return (
    <AppShell activePage="ai-status" title="สถานะ AI">
      <section className="dash-panel ai-status">
        <header>
          <h2>การประมวลผลวิดีโอ</h2>
          <UiButton type="button" loading={loading} onClick={refreshStatus}>รีเฟรชสถานะ</UiButton>
        </header>
        {error ? <p role="alert">โหลดสถานะ AI ไม่สำเร็จ กดรีเฟรชสถานะเพื่อลองอีกครั้ง</p>
          : !status ? <p role="status">กำลังโหลดสถานะ…</p>
          : <>
            <p className="ai-status-stage" role="status">{stages[status.stage] ?? stages.unknown}</p>
            <dl>
              {status.videoName && <div><dt>วิดีโอที่กำลังประมวลผล</dt><dd>{status.videoName}</dd></div>}
              {status.startedAt && <div><dt>เริ่มประมวลผล</dt><dd><time dateTime={status.startedAt}>{captureTime.format(new Date(status.startedAt))}</time></dd></div>}
              {status.device && <div><dt>อุปกรณ์ที่ใช้</dt><dd>{status.device}</dd></div>}
              <div><dt>วิดีโอที่รอในคิว</dt><dd>{status.queued} คลิป</dd></div>
            </dl>
          </>}
      </section>
    </AppShell>
  )
}
