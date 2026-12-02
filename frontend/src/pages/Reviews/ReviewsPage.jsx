import { useEffect, useState } from 'react'
import AppShell from '@/components/layout/app-shell/AppShell'
import { apiGet, apiPost, apiStream } from '@/services/api'
import './reviews.css'

export default function ReviewsPage() {
  const [items, setItems] = useState(null)
  const [selected, setSelected] = useState(null)
  const [frameUrl, setFrameUrl] = useState(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const request = new AbortController()
    apiGet('/reviews', { signal: request.signal })
      .then(({ items }) => { if (!request.signal.aborted) setItems(items) })
      .catch(() => { if (!request.signal.aborted) setError('โหลดรายการรอตรวจไม่สำเร็จ') })
    return () => request.abort()
  }, [])

  useEffect(() => {
    if (!selected?.hasFrame) return undefined
    const request = new AbortController()
    let objectUrl
    apiStream(`/reviews/${selected.id}/frame`, { signal: request.signal })
      .then((response) => response.blob())
      .then((blob) => {
        if (request.signal.aborted) return
        objectUrl = URL.createObjectURL(blob)
        setFrameUrl(objectUrl)
      })
      .catch(() => { if (!request.signal.aborted) setError('โหลดภาพเฟรมไม่สำเร็จ') })
    return () => {
      request.abort()
      if (objectUrl) URL.revokeObjectURL(objectUrl)
      setFrameUrl(null)
    }
  }, [selected])

  async function decide(decision) {
    if (!selected || busy) return
    setBusy(true)
    setError('')
    try {
      await apiPost(`/reviews/${selected.id}/decision`, { decision, note })
      setItems((current) => current.filter((item) => item.id !== selected.id))
      setSelected(null)
      setNote('')
    } catch (requestError) {
      setError(requestError.message || 'บันทึกผลตรวจไม่สำเร็จ')
    } finally {
      setBusy(false)
    }
  }

  return (
    <AppShell activePage="reviews" title="รายการรอตรวจสอบ">
      <section className="dash-panel reviews-panel">
        <header><h2>เฟรมที่รอตรวจสอบ</h2><span>{items?.length ?? '—'} รายการ</span></header>
        {error && <p role="alert" className="reviews-error">{error}</p>}
        {!items && !error && <p role="status">กำลังโหลดรายการ…</p>}
        {items?.length === 0 && <p>ไม่มีเฟรมที่รอตรวจสอบ</p>}
        <div className="reviews-layout">
          <ul className="reviews-list">
            {items?.map((item) => (
              <li key={item.id}>
                <button type="button" className={selected?.id === item.id ? 'selected' : ''} onClick={() => { setFrameUrl(null); setSelected(item); setNote(''); setError('') }}>
                  <strong>เฟรม #{item.id}</strong>
                  <span>{item.videoName} · {Math.floor(item.frameOffsetMs / 1000)} วินาที</span>
                  <small>ความเสี่ยง {item.riskLevel} · {item.confidence == null ? 'ไม่ระบุความมั่นใจ' : `${Math.round(item.confidence * 100)}%`}</small>
                </button>
              </li>
            ))}
          </ul>
          {selected && <div className="reviews-detail">
            <h3>ตรวจสอบเฟรม #{selected.id}</h3>
            {frameUrl ? <img src={frameUrl} alt={`เฟรมจาก ${selected.videoName}`} /> : <div className="reviews-frame-placeholder" role="img" aria-label="ยังไม่มีภาพเฟรม">{selected.hasFrame ? 'กำลังโหลดภาพ…' : 'ยังไม่มีภาพเฟรม'}</div>}
            <p>วิดีโอ {selected.videoName} · เวลา {Math.floor(selected.frameOffsetMs / 1000)} วินาที</p>
            <p>{selected.latitude == null ? 'ยังไม่มีพิกัด' : `พิกัด ${selected.latitude}, ${selected.longitude}`}</p>
            <label>หมายเหตุ <textarea value={note} onChange={(event) => setNote(event.target.value)} /></label>
            <div className="reviews-actions">
              <button type="button" disabled={busy || selected.latitude == null} onClick={() => decide('confirmed')}>ยืนยันจุดเสี่ยง</button>
              <button type="button" disabled={busy} onClick={() => decide('rejected')}>ไม่ใช่จุดเสี่ยง</button>
            </div>
            {selected.latitude == null && <p>ต้องมีพิกัดก่อนยืนยันจุดเสี่ยง</p>}
          </div>}
        </div>
      </section>
    </AppShell>
  )
}
