import UiButton from '@/components/ui/Button'
import { captureTime, getRiskStatusLabel, riskLabels } from '@/utils/risk-case-format'

export default function RiskCasesMobile({ cases, data, onSelect }) {
  return (
    <div className="risk-mobile-view">
      {data && <span className="risk-mobile-summary" role="status">{cases.length} จุด</span>}
      {cases.length > 0 && <ul className="risk-mobile-items">
        {cases.map((item) => {
          const [longitude, latitude] = item.confirmedLocation
          return (
            <li key={item.id}>
              <UiButton unstyled type="button" className="risk-mobile-card" aria-haspopup="dialog" onClick={() => onSelect(item)}>
                <span className="risk-mobile-card-header">
                  <strong>{item.id}</strong>
                  <span className={item.status || item.statusLabel ? 'risk-list-status' : 'risk-list-status is-missing'}>
                    {getRiskStatusLabel(item.status ?? item.statusLabel)}
                  </span>
                </span>
                <span className="risk-mobile-card-detail">
                  <span>{item.poleId || riskLabels[item.riskLevel] || 'จุดเสี่ยง'}</span>
                  <span>พิกัด {latitude.toFixed(5)}, {longitude.toFixed(5)}</span>
                  <time dateTime={item.capturedAt}>{captureTime.format(new Date(item.capturedAt))}</time>
                </span>
              </UiButton>
            </li>
          )
        })}
      </ul>}
    </div>
  )
}
