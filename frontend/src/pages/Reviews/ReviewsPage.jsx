import UiButton from '@/components/ui/Button'
import { useEffect, useState } from 'react'
import AppShell from '@/components/layout/app-shell/AppShell'
import { apiGet, apiPost, apiStream } from '@/services/api'
import { Input, Select } from 'antd'
import { riskLabels } from '@/utils/risk-case-format'
import './reviews.css'

export default function ReviewsPage() {
  const [items, setItems] = useState(null)
  const [selected, setSelected] = useState(null)
  const [frameUrl, setFrameUrl] = useState(null)
  const [photo, setPhoto] = useState(null)
  const [latitude, setLatitude] = useState('')
  const [longitude, setLongitude] = useState('')
  const [level, setLevel] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let request
    function loadReviews(event) {
      if (event?.detail && !/^video:[^:]+:(processed|deleted)$/.test(event.detail)) return
      request?.abort()
      request = new AbortController()
      const { signal } = request
      apiGet('/reviews', { signal })
        .then(({ items }) => {
          if (signal.aborted) return
          setItems(items)
          setSelected(current => items.some(item => item.id === current?.id) ? current : null)
        })
        .catch(() => { if (!signal.aborted) setError('โหลดรายการรอตรวจไม่สำเร็จ') })
    }
    loadReviews()
    window.addEventListener('reviews-updated', loadReviews)
    window.addEventListener('notification-updated', loadReviews)
    return () => {
      request.abort()
      window.removeEventListener('reviews-updated', loadReviews)
      window.removeEventListener('notification-updated', loadReviews)
    }
  }, [])

  useEffect(() => {
    if (!selected?.hasFrame) return undefined
    const request = new AbortController()
    let objectUrl
    apiStream(`/reviews/${selected.id}/frame${photo ? `?evidence=${photo}` : ''}`, { signal: request.signal })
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
  }, [selected, photo])

  async function decide(decision) {
    if (!selected || busy) return
    setBusy(true)
    setError('')
    try {
      const payload = { decision, note }
      if (decision === 'confirmed') Object.assign(payload, { riskLevel: level, latitude: Number(latitude), longitude: Number(longitude) })
      await apiPost(`/reviews/${selected.id}/decision`, payload)
      setItems((current) => current.filter((item) => item.id !== selected.id))
      window.dispatchEvent(new Event('reviews-updated'))
      setSelected(null)
      setNote('')
    } catch (requestError) {
      setError(requestError.message || 'บันทึกผลตรวจไม่สำเร็จ')
    } finally {
      setBusy(false)
    }
  }

  function openFrame(item, event) {
    if (busy) return
    setFrameUrl(null)
    setSelected(item)
    setPhoto(item.evidence?.[0]?.id ?? null)
    setLatitude(String(item.latitude ?? ''))
    setLongitude(String(item.longitude ?? ''))
    setLevel(item.riskLevel === 'pending' ? '' : item.riskLevel)
    setNote('')
    setError('')
    if (window.matchMedia('(max-width: 760px)').matches) {
      event.currentTarget.closest('.patrol-dashboard')?.querySelector('.dash-scroll')?.scrollTo(0, 0)
    }
  }

  function closeDetail(event) {
    if (busy) return
    setSelected(null)
    setNote('')
    setError('')
    if (window.matchMedia('(max-width: 760px)').matches) {
      event.currentTarget.closest('.patrol-dashboard')?.querySelector('.dash-scroll')?.scrollTo(0, 0)
    }
  }

  return (
    <AppShell activePage="reviews" title="รายการรอตรวจสอบ" onBack={selected ? closeDetail : undefined} backLabel="กลับไปรายการเฟรม">
      <section className={`dash-panel reviews-panel${selected ? ' reviews-panel--detail' : ''}`}>
        <header><h2>เฟรมที่รอตรวจสอบ</h2><span>{items?.length ?? '—'} รายการ</span></header>
        {error && <p role="alert" className="reviews-error">{error}</p>}
        {!items && !error && <p role="status">กำลังโหลดรายการ…</p>}
        {items?.length === 0 && <p>ไม่มีเฟรมที่รอตรวจสอบ</p>}
        <div className={`reviews-layout${selected ? ' reviews-layout--selected' : ''}`}>
          <ul className="reviews-list">
            {items?.map((item) => (
              <li key={item.id}>
                <UiButton unstyled type="button" disabled={busy} className={selected?.id === item.id ? 'selected' : ''} onClick={(event) => openFrame(item, event)}>
                  <strong>เฟรม #{item.id} {item.side === 'left' ? 'ฝั่งซ้าย' : item.side === 'right' ? 'ฝั่งขวา' : ''}</strong>
                  <span>{item.videoName} · {Math.floor(item.frameOffsetMs / 1000)} วินาที</span>
                  <small>ความเสี่ยง {item.riskLevel === 'pending' ? 'รอประเมิน' : riskLabels[item.riskLevel] ?? item.riskLevel} · {item.confidence == null ? 'ไม่ระบุความมั่นใจ' : `${Math.round(item.confidence * 100)}%`}</small>
                </UiButton>
              </li>
            ))}
          </ul>
          {selected && <div className="reviews-detail">
            <div className="reviews-detail-header">
              <h3>ตรวจสอบเฟรม #{selected.id}</h3>
              <UiButton unstyled type="button" disabled={busy} className="reviews-detail-close" aria-label="ปิดรายละเอียดเฟรม" onClick={closeDetail}>×</UiButton>
            </div>
            {selected.evidence?.length > 0 && <div className="reviews-actions">{selected.evidence.map((e) => (
              <UiButton unstyled type="button" key={e.id} disabled={busy} aria-pressed={photo === e.id} onClick={() => setPhoto(e.id)}>{e.tag === 'wire' ? 'ซ้อนแนวสาย' : 'ซ้อนเสา'} · {(e.offsetMs / 1000).toFixed(1)} วิ</UiButton>
            ))}</div>}
            {frameUrl ? <img src={frameUrl} alt={`เฟรมจาก ${selected.videoName}`} /> : <div className="reviews-frame-placeholder" role="img" aria-label="ยังไม่มีภาพเฟรม">{selected.hasFrame ? 'กำลังโหลดภาพ…' : 'ยังไม่มีภาพเฟรม'}</div>}
            <p>
              วิดีโอ {selected.videoName} · เวลา {((selected.evidence?.find(e => e.id === photo)?.offsetMs ?? selected.frameOffsetMs) / 1000).toFixed(1)} วินาที
            </p>
            <p>
              {selected.latitude == null ? 'ยังไม่มีพิกัด' : `พิกัด ${selected.latitude}, ${selected.longitude}`}
            </p>
            <label>ระดับที่ผู้ตรวจประเมิน
              <Select value={level || undefined} placeholder="เลือกระดับ" options={Object.entries(riskLabels).map(([value, label]) => ({ value, label }))} onChange={setLevel} />
            </label>
            <label>ละติจูดของจุดบนแผนที่<Input type="number" step="any" value={latitude} onChange={(e) => setLatitude(e.target.value)} /></label>
            <label>ลองจิจูดของจุดบนแผนที่<Input type="number" step="any" value={longitude} onChange={(e) => setLongitude(e.target.value)} /></label>
            <label>หมายเหตุ <Input.TextArea value={note} onChange={(event) => setNote(event.target.value)} /></label>
            <div className="reviews-actions">
              <UiButton unstyled type="button" disabled={busy || !level || !latitude || !longitude} onClick={() => decide('confirmed')}>ยืนยันจุดเสี่ยง</UiButton>
              <UiButton unstyled type="button" disabled={busy} onClick={() => decide('rejected')}>ไม่ใช่จุดเสี่ยง</UiButton>
            </div>
            {(!latitude || !longitude) && <p>ต้องมีพิกัดก่อนยืนยันจุดเสี่ยง</p>}
          </div>}
        </div>
      </section>
    </AppShell>
  )
}
