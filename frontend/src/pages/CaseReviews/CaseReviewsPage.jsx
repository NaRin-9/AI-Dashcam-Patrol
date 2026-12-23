import UiButton from '@/components/ui/Button'
import { useEffect, useMemo, useState } from 'react'
import AppShell from '@/components/layout/app-shell/AppShell'
import FilterPopover from '@/components/ui/FilterPopover'
import RiskDetails from '@/components/risk-cases/RiskDetails'
import RiskCasesDesktop from '@/pages/RiskCases/RiskCasesDesktop'
import RiskCasesMobile from '@/pages/RiskCases/RiskCasesMobile'
import useMediaQuery from '@/hooks/useMediaQuery'
import { apiGet, apiPut } from '@/services/api'
import { useSearchParams } from '@/routes/router'
import { getCaseStatusLabel, riskLabels } from '@/utils/risk-case-format'
import '@/pages/RiskCases/risk-case-list.css'

const caseDayKey = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' })
const emptyFilters = () => ({ risk: [], status: [], date: 'all', from: '', to: '' })
const getDayKey = (timestamp) => timestamp ? caseDayKey.format(new Date(timestamp)) : ''
const normalizeDate = (value) => typeof value === 'string' ? value : value?.format?.('YYYY-MM-DD') || ''

const STATUS_TABS = [
  { key: 'all', label: 'ทั้งหมด' },
  { key: 'pending', label: 'รอตรวจรับ' },
  { key: 'rework', label: 'ส่งกลับแก้ไข' },
  { key: 'approved', label: 'ตรวจรับแล้ว' },
]

export default function CaseReviewsPage() {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [statusTab, setStatusTab] = useState('all')
  const [filters, setFilters] = useState(emptyFilters)
  const [query, setQuery] = useState('')
  const [selectedId, setSelectedId] = useState(null)
  const [searchParams, setSearchParams] = useSearchParams()
  const linkedId = searchParams.get('case')
  const isMobile = useMediaQuery('(max-width: 760px)')
  const isCompact = useMediaQuery('(max-width: 1100px)')

  useEffect(() => {
    const request = new AbortController()
    apiGet('/risk-cases', { signal: request.signal })
      .then((result) => { if (!request.signal.aborted) setData(result) })
      .catch(() => { if (!request.signal.aborted) setError('โหลดรายการงานไม่สำเร็จ') })
    return () => request.abort()
  }, [])

  const submitted = useMemo(() => (data?.cases ?? []).filter((item) => item.reviewStatus), [data])
  const tabCounts = useMemo(() => {
    const counts = { all: submitted.length, pending: 0, rework: 0, approved: 0 }
    for (const item of submitted) {
      if (Object.hasOwn(counts, item.reviewStatus)) counts[item.reviewStatus] += 1
    }
    return counts
  }, [submitted])

  const statusOptions = useMemo(() => [...new Set(submitted.map((item) => item.reviewStatus))]
    .map((value) => ({ value, label: getCaseStatusLabel({ reviewStatus: value }) })), [submitted])
  const filterGroups = [
    { key: 'risk', label: 'ระดับความเสี่ยง', options: Object.entries(riskLabels).map(([value, label]) => ({ value, label })) },
    { key: 'status', label: 'สถานะงาน', options: statusOptions },
  ]
  const hasFilters = Boolean(filters.risk.length || filters.status.length || filters.date !== 'all')
  const cases = useMemo(() => {
    const term = query.trim().toLowerCase()
    const today = getDayKey(new Date().toISOString())
    const weekStart = getDayKey(new Date(Date.now() - 6 * 86400000).toISOString())
    const from = normalizeDate(filters.from)
    const to = normalizeDate(filters.to)
    return submitted.filter((item) => {
      if (statusTab !== 'all' && item.reviewStatus !== statusTab) return false
      if (term && !item.id.toLowerCase().includes(term) && !item.poleId?.toLowerCase().includes(term)) return false
      if (filters.risk.length && !filters.risk.includes(item.riskLevel)) return false
      if (filters.status.length && !filters.status.includes(item.reviewStatus)) return false
      const day = getDayKey(item.capturedAt)
      if (filters.date === 'today' && day !== today) return false
      if (filters.date === 'week' && (day < weekStart || day > today)) return false
      if (filters.date === 'custom' && (!day || (from && day < from) || (to && day > to))) return false
      return true
    }).sort((a, b) => Date.parse(b.capturedAt) - Date.parse(a.capturedAt))
  }, [submitted, statusTab, filters, query])
  const selected = data?.cases?.find((item) => item.id === (selectedId ?? linkedId))

  function closeDetails() {
    setSelectedId(null)
    if (linkedId) {
      const next = new URLSearchParams(searchParams)
      next.delete('case')
      setSearchParams(next, { replace: true })
    }
  }

  async function review(decision, note) {
    await apiPut(`/risk-cases/${encodeURIComponent(selected.id)}/review`, { decision, note })
    const fresh = await apiGet('/risk-cases')
    setData(fresh)
    window.dispatchEvent(new Event('case-reviews-updated'))
  }

  const filterButton = <FilterPopover value={filters} onApply={setFilters} emptyValue={emptyFilters} groups={filterGroups} active={hasFilters} title="ตัวกรองงานตรวจรับ" ariaLabel="ตัวกรองงานตรวจรับ" mobile={isMobile} dateFilter />

  return (
    <AppShell activePage="case-reviews" title="ตรวจรับงานแก้ไข" query={query} onQueryChange={setQuery} searchAction={isMobile ? filterButton : undefined}>
      <div className="dash-grid risk-list-grid">
        <section className="dash-panel risk-list" aria-label="งานที่ผู้ใช้ส่งตรวจรับ">
          {data && (
            <div className="case-review-tabs" role="tablist" aria-label="สถานะงานตรวจรับ">
              {STATUS_TABS.map((tab) => {
                const isSelected = statusTab === tab.key
                return (
                  <UiButton
                    key={tab.key}
                    unstyled
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    className={`case-review-tab${isSelected ? ' is-active' : ''}`}
                    onClick={() => setStatusTab(tab.key)}
                  >
                    <span>{tab.label}</span>
                    <small>{tabCounts[tab.key]}</small>
                  </UiButton>
                )
              })}
            </div>
          )}
          {isCompact
            ? <RiskCasesMobile cases={cases} data={data} filter={!isMobile ? filterButton : null} countLabel="งาน" onSelect={(item) => setSelectedId(item.id)} />
            : <RiskCasesDesktop cases={cases} data={data} filter={filterButton} onSelect={(item) => setSelectedId(item.id)} />}
          {error && <p className="dash-empty" role="alert">{error}</p>}
          {!data && !error && <p className="dash-empty" role="status">กำลังโหลดงาน…</p>}
          {data && !cases.length && <p className="dash-empty" role="status">{query || hasFilters || statusTab !== 'all' ? 'ไม่พบงานที่ตรงกับการค้นหาหรือตัวกรอง' : 'ยังไม่มีงานที่ส่งตรวจรับ'}</p>}
          {selected && <RiskDetails riskCase={selected} onClose={closeDetails} onReview={review} />}
        </section>
      </div>
    </AppShell>
  )
}
