import { captureTime, getCaseStatusLabel, riskLabels } from '@/utils/risk-case-format'
import { groupCasesByDate } from './risk-case-date-groups'

export default function RiskCasesDesktop({ cases, data, filter, onSelect }) {
  return (
    <>
      <div className="risk-list-tools">
        <span role="status">{data && `${cases.length} จุด`}</span>
        {filter}
      </div>
      {cases.length > 0 && <div className="risk-cases-table-wrap">
        <table className="risk-cases-table">
          <caption className="sr-only">ตารางรายการจุดเสี่ยง</caption>
          <thead>
            <tr>
              <th scope="col">รหัสเคส</th>
              <th scope="col">เสาไฟ</th>
              <th scope="col">ระดับความเสี่ยง</th>
              <th scope="col">พิกัด</th>
              <th scope="col">ตรวจพบเมื่อ</th>
              <th scope="col">สถานะ</th>
            </tr>
          </thead>
          <tbody>
            {groupCasesByDate(cases).flatMap((group) => [
              <tr key={`date-${group.key}`} className="risk-date-row"><th colSpan={6} scope="colgroup"><span>{group.label}</span><small>{group.items.length} จุด</small></th></tr>,
              ...group.items.map((item) => {
              const [longitude, latitude] = item.confirmedLocation ?? []
              const hasCoordinates = Number.isFinite(latitude) && Number.isFinite(longitude)
              const riskLabel = riskLabels[item.riskLevel] || 'จุดเสี่ยง'
              return (
                <tr key={item.id} className="risk-cases-row" role="button" tabIndex={0} aria-label={`ดูรายละเอียดเคส ${item.id}`} aria-haspopup="dialog" onClick={() => onSelect(item)} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onSelect(item) } }}>
                  <th scope="row">{item.id}</th>
                  <td>{item.poleId || 'ยังไม่มีข้อมูล'}</td>
                  <td>
                    <span className="risk-table-level" data-risk-level={item.riskLevel}>
                      {riskLabel}
                    </span>
                  </td>
                  <td className="risk-table-coordinates">
                    {hasCoordinates ? `${latitude.toFixed(5)}, ${longitude.toFixed(5)}` : 'ยังไม่มีข้อมูล'}
                  </td>
                  <td>
                    <time dateTime={item.capturedAt}>{captureTime.format(new Date(item.capturedAt))}</time>
                  </td>
                  <td>
                    <span className={item.status || item.statusLabel ? 'risk-list-status' : 'risk-list-status is-missing'}>
                      {getCaseStatusLabel(item)}
                    </span>
                  </td>
                </tr>
              )
              }),
            ])}
          </tbody>
        </table>
      </div>}
    </>
  )
}
