import { useMemo, useState } from 'react'
import { ListFilter } from 'lucide-react'
import RiskDetails from '@/components/risk-cases/RiskDetails'
import AppShell from '@/components/layout/app-shell/AppShell'
import useMediaQuery from '@/hooks/useMediaQuery'
import useSurvey from '@/hooks/useSurvey'
import RiskCasesDesktop from './RiskCasesDesktop'
import RiskCasesMobile from './RiskCasesMobile'
import { riskLabels } from '@/utils/risk-case-format'
import './risk-case-list.css'

function RiskLevelSelect({ value, onChange }) {
  return (
    <select aria-label="ระดับความเสี่ยง" value={value} onChange={(event) => onChange(event.target.value)}>
      <option value="">ทั้งหมด</option>
      {Object.entries(riskLabels).map(([level, label]) => <option key={level} value={level}>{label}</option>)}
    </select>
  )
}

export default function RiskCasesPage() {
  const { data, error } = useSurvey()
  const [query, setQuery] = useState('')
  const term = query.trim().toLowerCase()
  const [risk, setRisk] = useState('')
  const [selectedCase, setSelectedCase] = useState(null)
  const isMobile = useMediaQuery('(max-width: 760px)')
  const filteredData = useMemo(() => {
    if (!data) return null
    const cases = (data.cases ?? []).filter((item) => {
      const matchesSearch = item.id.toLowerCase().includes(term) ||
        item.poleId?.toLowerCase().includes(term)
      return matchesSearch && (!risk || item.riskLevel === risk)
    }).sort((a, b) => Date.parse(b.capturedAt) - Date.parse(a.capturedAt))
    return { cases }
  }, [data, term, risk])
  const cases = filteredData?.cases ?? []
  const riskFilter = (
    <label>
      ระดับความเสี่ยง
      <RiskLevelSelect value={risk} onChange={setRisk} />
    </label>
  )

  return (
    <AppShell
      activePage="cases"
      title="รายการจุดเสี่ยง"
      query={query}
      onQueryChange={setQuery}
      searchAction={
        isMobile && (
          <span className="risk-list-filter" data-active={Boolean(risk)}>
            <ListFilter aria-hidden="true" size={23} />
            <RiskLevelSelect value={risk} onChange={setRisk} />
          </span>
        )
      }
    >
      <div className="dash-grid risk-list-grid">
        <section className="dash-panel risk-list" aria-label="รายการจุดเสี่ยง">
          {isMobile ? (
            <RiskCasesMobile cases={cases} data={data} onSelect={setSelectedCase} />
          ) : (
            <RiskCasesDesktop cases={cases} data={data} filter={riskFilter} onSelect={setSelectedCase} />
          )}
          {error && <p className="dash-empty" role="alert">โหลดรายการจุดเสี่ยงไม่สำเร็จ <button onClick={() => window.location.reload()}>ลองอีกครั้ง</button></p>}
          {!error && !data && <p className="dash-empty" role="status">กำลังโหลดจุดเสี่ยง…</p>}
          {data && !cases.length && <p className="dash-empty" role="status">{term || risk ? 'ไม่พบจุดเสี่ยงที่ตรงกับการค้นหา' : 'ยังไม่มีจุดเสี่ยงที่ยืนยันแล้ว'}</p>}
          {selectedCase && <RiskDetails riskCase={selectedCase} onClose={() => setSelectedCase(null)} />}
        </section>
      </div>
    </AppShell>
  )
}
