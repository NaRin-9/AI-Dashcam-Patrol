
import UiButton from '@/components/ui/Button'
import { captureTime, getCaseStatusLabel, riskLabels } from '@/utils/risk-case-format'
import { groupCasesByDate } from './risk-case-date-groups'

export default function RiskCasesMobile({ cases, data, filter, onSelect, countLabel = 'จุด' }) {
  return (
    <div className="risk-mobile-view">

      <div className="risk-mobile-toolbar">
        <span className="risk-mobile-summary" role="status">
          {data && `${cases.length} ${countLabel}`}
        </span>
        {filter}
      </div>

      {cases.length > 0 && <ul className="risk-mobile-items">
        {groupCasesByDate(cases).flatMap((group) => [
          <li key={`date-${group.key}`} className="risk-date-divider"><span>{group.label}</span><small>{group.items.length} {countLabel}</small></li>,
          ...group.items.map((item) => {
          const [longitude, latitude] = item.confirmedLocation ?? []
          const hasCoordinates = Number.isFinite(latitude) && Number.isFinite(longitude)
          return (
            <li key={item.id}>
              <UiButton unstyled type="button" className="risk-mobile-card" aria-haspopup="dialog" onClick={() => onSelect(item)}>
                <span className="risk-mobile-card-header">
                  <strong>{item.id}</strong>
                  <span className={item.status || item.statusLabel ? 'risk-list-status' : 'risk-list-status is-missing'}>
                    {getCaseStatusLabel(item)}
                  </span>
                </span>
                <span className="risk-mobile-card-detail">
                  <span>{item.poleId || riskLabels[item.riskLevel] || 'จุดเสี่ยง'}</span>
                  <span>{hasCoordinates ? `พิกัด ${latitude.toFixed(5)}, ${longitude.toFixed(5)}` : 'ยังไม่มีพิกัด'}</span>
                  <time dateTime={item.capturedAt}>{captureTime.format(new Date(item.capturedAt))}</time>
                </span>
              </UiButton>
            </li>
          )
          }),
        ])}
      </ul>}
    </div>
  )
}
