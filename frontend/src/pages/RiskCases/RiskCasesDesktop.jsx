import { captureTime, getRiskStatusLabel, riskLabels } from '@/utils/risk-case-format'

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
            {cases.map((item) => {
              const [longitude, latitude] = item.confirmedLocation ?? []
              const hasCoordinates = Number.isFinite(latitude) && Number.isFinite(longitude)
              const riskLabel = riskLabels[item.riskLevel] || 'จุดเสี่ยง'
              return (
                <tr key={item.id}>
                  <th scope="row">
                    <button
                      type="button"
                      className="risk-table-case-link"
                      aria-haspopup="dialog"
                      onClick={() => onSelect(item)}
                    >
                      {item.id}
                    </button>
                  </th>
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
                      {getRiskStatusLabel(item.status ?? item.statusLabel)}
                    </span>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>}
    </>
  )
}
