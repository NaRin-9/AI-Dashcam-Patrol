import { useEffect, useState } from 'react'
import { ConfigProvider, Modal, theme } from 'antd'
import UiButton from '@/components/ui/Button'
import Toast from '@/components/ui/Toast'
import { useAppearance } from '@/contexts/AppearanceContext'
import { apiStream } from '@/services/api'
import { captureTime, getCaseStatusLabel, riskLabels } from '@/utils/risk-case-format'
import './risk-details.css'

function CaseFrame({ id }) {
  const [url, setUrl] = useState('')
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const request = new AbortController()
    let objectUrl
    apiStream(`/risk-cases/${encodeURIComponent(id)}/frame`, { signal: request.signal })
      .then(response => response.blob())
      .then(blob => {
        if (request.signal.aborted) return
        objectUrl = URL.createObjectURL(blob)
        setUrl(objectUrl)
      })
      .catch(() => { if (!request.signal.aborted) setFailed(true) })
    return () => {
      request.abort()
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [id])
  if (failed || !url) return <p className="risk-details-no-image">{failed ? 'โหลดภาพของเคสนี้ไม่สำเร็จ' : 'กำลังโหลดภาพ…'}</p>
  return <img className="risk-details-image" src={url} alt={`ภาพจุดเสี่ยง ${id}`} onError={() => setFailed(true)} />
}

export default function RiskDetails({ riskCase, onClose, loading = false, onStatusChange, onReview }) {
  const resolvedTheme = useAppearance()?.resolvedTheme
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [toast, setToast] = useState('')
  const [reviewNote, setReviewNote] = useState('')
  const [photo, setPhoto] = useState(null)
  const [previewUrl, setPreviewUrl] = useState('')
  const [savedPhotoUrl, setSavedPhotoUrl] = useState('')
  const [savedPhotoError, setSavedPhotoError] = useState(false)
  const nextStatus = riskCase.status === 'open' ? 'in_progress' : riskCase.status === 'in_progress' ? 'resolved' : null

  function selectPhoto(event) {
    const file = event.target.files?.[0]
    setPhoto(null)
    setSaveError('')
    if (!file) return
    if (!['image/jpeg', 'image/png'].includes(file.type) || file.size === 0 || file.size > 5 * 1024 * 1024) {
      setSaveError('กรุณาเลือกภาพ JPEG หรือ PNG ขนาดไม่เกิน 5 MB')
      return
    }
    setPhoto(file)
  }

  useEffect(() => {
    if (!photo) { setPreviewUrl(''); return }
    const url = URL.createObjectURL(photo)
    setPreviewUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [photo])

  useEffect(() => {
    if (!riskCase.hasResolutionPhoto) return
    const request = new AbortController()
    let url
    setSavedPhotoUrl('')
    setSavedPhotoError(false)
    apiStream(`/risk-cases/${encodeURIComponent(riskCase.id)}/resolution-photo`, { signal: request.signal })
      .then((response) => response.blob())
      .then((blob) => {
        if (request.signal.aborted) return
        url = URL.createObjectURL(blob)
        setSavedPhotoUrl(url)
      })
      .catch(() => { if (!request.signal.aborted) setSavedPhotoError(true) })
    return () => { request.abort(); if (url) URL.revokeObjectURL(url) }
  }, [riskCase.id, riskCase.hasResolutionPhoto, riskCase.statusUpdatedAt])

  async function changeStatus() {
    if (nextStatus === 'resolved' && !photo) {
      setSaveError('กรุณาถ่ายหรือเลือกภาพหลังดำเนินงาน')
      return
    }
    setSaving(true)
    setSaveError('')
    try {
      await onStatusChange(nextStatus, note.trim(), photo)
      setNote('')
      setPhoto(null)
      setToast(nextStatus === 'in_progress' ? 'เริ่มดำเนินการแล้ว' : 'ส่งงานให้ผู้ดูแลตรวจรับแล้ว')
    } catch (error) {
      setSaveError(error?.message || 'บันทึกสถานะงานไม่สำเร็จ')
    } finally {
      setSaving(false)
    }
  }
  async function review(decision) {
    if (decision === 'rework' && !reviewNote.trim()) {
      setSaveError('กรุณาระบุเหตุผลที่ส่งกลับแก้ไข')
      return
    }
    setSaving(true)
    setSaveError('')
    try {
      await onReview(decision, reviewNote.trim())
      setReviewNote('')
      setToast(decision === 'approved' ? 'ตรวจรับงานเรียบร้อยแล้ว' : 'ส่งงานกลับไปแก้ไขแล้ว')
    } catch (error) {
      setSaveError(error?.message || 'บันทึกผลตรวจรับไม่สำเร็จ')
    } finally {
      setSaving(false)
    }
  }
  const [longitude, latitude] = riskCase.confirmedLocation ?? []
  const hasCoordinates = Number.isFinite(latitude) && Number.isFinite(longitude)
  const mapsUrl = new URL('https://www.google.com/maps/dir/')
  mapsUrl.searchParams.set('api', '1')
  mapsUrl.searchParams.set('destination', `${latitude},${longitude}`)

  return (
    <ConfigProvider theme={{ algorithm: resolvedTheme === 'dark' ? theme.darkAlgorithm : theme.defaultAlgorithm }}>
    <Modal
      className="risk-details"
      title="รายละเอียดจุดเสี่ยง"
      open
      centered
      width={464}
      loading={loading}
      footer={null}
      onCancel={() => { if (!saving) onClose() }}
    >
      <article className="risk-details-card">
        {riskCase.hasFrame ? (
          <CaseFrame key={riskCase.id} id={riskCase.id} />
        ) : riskCase.imageUrl ? (
          <img className="risk-details-image" src={riskCase.imageUrl} alt={`ภาพจุดเสี่ยง ${riskCase.id}`} />
        ) : (
          <p className="risk-details-no-image">ไม่มีภาพของเคสนี้</p>
        )}
        <p className="risk-details-date">
          วันที่ตรวจพบ <time dateTime={riskCase.capturedAt}>{captureTime.format(new Date(riskCase.capturedAt))}</time>
        </p>
        <dl className="risk-details-fields">
          <div className="risk-details-case"><dt>รหัสเคส</dt><dd><strong>{riskCase.id}</strong></dd></div>
          <div><dt>รหัสเสาไฟ</dt><dd>{riskCase.poleId || 'ยังไม่มีข้อมูล'}</dd></div>
          <div><dt>ความเสี่ยง</dt><dd>{riskLabels[riskCase.riskLevel] ?? 'จุดเสี่ยง'}</dd></div>
          <div className="risk-details-status" data-has-status={Boolean(riskCase.status || riskCase.statusLabel)}>
            <dt>สถานะงาน</dt><dd>{getCaseStatusLabel(riskCase)}</dd>
          </div>
          {riskCase.statusUpdatedAt && <div><dt>อัปเดตล่าสุด</dt><dd>{captureTime.format(new Date(riskCase.statusUpdatedAt))}{riskCase.statusUpdatedBy && ` โดย ${riskCase.statusUpdatedBy}`}</dd></div>}
          {riskCase.resolutionNote && <div><dt>หมายเหตุ</dt><dd>{riskCase.resolutionNote}</dd></div>}
          {riskCase.reviewNote && <div><dt>ผลตรวจรับ</dt><dd>{riskCase.reviewNote}</dd></div>}
          {riskCase.reviewedAt && <div><dt>ตรวจรับเมื่อ</dt><dd>{captureTime.format(new Date(riskCase.reviewedAt))}{riskCase.reviewedBy && ` โดย ${riskCase.reviewedBy}`}</dd></div>}
          <div><dt>{riskCase.coordinateSource === 'camera_estimate' ? 'พิกัดประมาณ' : 'พิกัด'}</dt><dd>{hasCoordinates ? `${latitude.toFixed(6)}, ${longitude.toFixed(6)}` : 'ยังไม่มีข้อมูล'}</dd></div>
        </dl>
        {riskCase.hasResolutionPhoto && (
          <div className="risk-details-evidence">
            <strong>ภาพหลังดำเนินงาน</strong>
            {savedPhotoUrl && <img src={savedPhotoUrl} alt={`ภาพหลังดำเนินงานของเคส ${riskCase.id}`} />}
            {!savedPhotoUrl && !savedPhotoError && <span role="status">กำลังโหลดภาพ…</span>}
            {savedPhotoError && <span role="alert">โหลดภาพไม่สำเร็จ</span>}
          </div>
        )}
        {onStatusChange && nextStatus && (
          <div className="risk-details-actions">
            {nextStatus === 'resolved' && (
              <>
                <label htmlFor="risk-resolution-note">หมายเหตุการดำเนินงาน (ไม่บังคับ)
                  <textarea id="risk-resolution-note" value={note} maxLength={2000} onChange={(event) => { setNote(event.target.value); setSaveError('') }} disabled={saving} rows={3} placeholder="ระบุสิ่งที่ดำเนินการแล้ว หากต้องการ" />
                </label>
                <label htmlFor="risk-resolution-camera">ถ่ายภาพหลังดำเนินงาน
                  <input id="risk-resolution-camera" type="file" accept="image/jpeg,image/png" capture="environment" disabled={saving} onChange={selectPhoto} />
                </label>
                {previewUrl && <img className="risk-details-photo-preview" src={previewUrl} alt="ภาพหลังดำเนินงานที่เลือก" />}
              </>
            )}
            {saveError && <p role="alert" className="risk-details-error">{saveError}</p>}
            <UiButton type="button" loading={saving} onClick={changeStatus} fullWidth>
              {nextStatus === 'in_progress' ? 'เริ่มดำเนินการ' : 'ส่งตรวจรับงาน'}
            </UiButton>
          </div>
        )}
        {onReview && riskCase.reviewStatus === 'pending' && (
          <div className="risk-details-actions">
            <label htmlFor="case-review-note">เหตุผลเมื่อส่งกลับแก้ไข
              <textarea id="case-review-note" value={reviewNote} maxLength={2000} onChange={(event) => { setReviewNote(event.target.value); setSaveError('') }} disabled={saving} rows={3} placeholder="ระบุสิ่งที่ต้องแก้ไข" />
            </label>
            {saveError && <p role="alert" className="risk-details-error">{saveError}</p>}
            <div className="risk-review-buttons">
              <UiButton type="button" loading={saving} onClick={() => review('approved')}>ตรวจรับงาน</UiButton>
              <UiButton type="button" variant="secondary" disabled={saving} onClick={() => review('rework')}>ส่งกลับแก้ไข</UiButton>
            </div>
          </div>
        )}
        {hasCoordinates && (
          <a className="risk-details-directions" href={mapsUrl.href} target="_blank" rel="noopener noreferrer">
            นำทางด้วย Google Maps ↗
          </a>
        )}
      </article>
    </Modal>
    {toast && <Toast title="บันทึกสำเร็จ" message={toast} onClose={() => setToast('')} />}
    </ConfigProvider>
  )
}
