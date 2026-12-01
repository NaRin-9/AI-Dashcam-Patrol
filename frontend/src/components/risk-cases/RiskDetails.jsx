import { Modal } from 'antd'
import { captureTime, getRiskStatusLabel, riskLabels } from '@/utils/risk-case-format'
import './risk-details.css'

export default function RiskDetails({ riskCase, onClose, loading = false }) {
  const [longitude, latitude] = riskCase.confirmedLocation ?? []
  const hasCoordinates = Number.isFinite(latitude) && Number.isFinite(longitude)
  const mapsUrl = new URL('https://www.google.com/maps/dir/')
  mapsUrl.searchParams.set('api', '1')
  mapsUrl.searchParams.set('destination', `${latitude},${longitude}`)

  return (
    <Modal
      className="risk-details"
      title="รายละเอียดจุดเสี่ยง"
      open
      centered
      width={464}
      loading={loading}
      footer={null}
      onCancel={onClose}
    >
      <article className="risk-details-card">
        {riskCase.imageUrl ? (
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
            <dt>สถานะงาน</dt><dd>{getRiskStatusLabel(riskCase.status ?? riskCase.statusLabel)}</dd>
          </div>
          <div><dt>พิกัด</dt><dd>{hasCoordinates ? `${latitude.toFixed(6)}, ${longitude.toFixed(6)}` : 'ยังไม่มีข้อมูล'}</dd></div>
        </dl>
        {hasCoordinates && (
          <a className="risk-details-directions" href={mapsUrl.href} target="_blank" rel="noopener noreferrer">
            นำทางด้วย Google Maps ↗
          </a>
        )}
      </article>
    </Modal>
  )
}
