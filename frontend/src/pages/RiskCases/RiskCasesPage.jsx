import UiButton from '@/components/ui/Button'
import { useEffect, useMemo, useState } from 'react'
import RiskDetails from '@/components/risk-cases/RiskDetails'
import AppShell from '@/components/layout/app-shell/AppShell'
import FilterPopover from '@/components/ui/FilterPopover'
import useMediaQuery from '@/hooks/useMediaQuery'
import { apiGet, apiPut, apiPutForm } from '@/services/api'
import { useAuth } from '@/contexts/AuthContext'
import { useSearchParams } from '@/routes/router'
import RiskCasesDesktop from './RiskCasesDesktop'
import RiskCasesMobile from './RiskCasesMobile'
import { getCaseStatusLabel, riskLabels } from '@/utils/risk-case-format'
import './risk-case-list.css'

const missingStatusValue = '__missing__'
const missingStatusLabel = 'ยังไม่มีข้อมูล'
const statusValue = (item) => item.reviewStatus ? `review:${item.reviewStatus}` : item.status ?? item.statusLabel ?? missingStatusValue
const caseDayKey = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' })
const emptyFilters = () => ({ risk: [], status: [], date: 'all', from: '', to: '' })
function getDayKey(timestamp) {
  return timestamp ? caseDayKey.format(new Date(timestamp)) : ''
}

function normalizeDate(value) {
  return typeof value === 'string' ? value : value?.format?.('YYYY-MM-DD') || ''
}

export default function RiskCasesPage() {
  const { isUser, user } = useAuth()
  const [result, setResult] = useState({ data: null, error: false })
  const { data, error } = result
  useEffect(() => {
    const request = new AbortController()
    apiGet('/risk-cases', { signal: request.signal })
      .then((data) => { if (!request.signal.aborted) setResult({ data, error: false }) })
      .catch(() => { if (!request.signal.aborted) setResult({ data: null, error: true }) })
    return () => request.abort()
  }, [])
  const [searchParams, setSearchParams] = useSearchParams()
  const [query, setQuery] = useState('')
  const [filters, setFilters] = useState(() => ({
    ...emptyFilters(),
    risk: ['touching', 'near'].includes(searchParams.get('risk')) ? [searchParams.get('risk')] : [],
  }))
  const [selectedCase, setSelectedCase] = useState(null)
  const linkedCaseId = searchParams.get('case')
  const openedCaseId = selectedCase?.id ?? linkedCaseId
  const openedCase = data?.cases?.find((item) => item.id === openedCaseId)
  const linkedCaseMissing = linkedCaseId && data && !openedCase && !error
  const isMobile = useMediaQuery('(max-width: 760px)')
  const isCompact = useMediaQuery('(max-width: 1100px)')
  const statusOptions = useMemo(() => {
    const values = new Set((data?.cases ?? []).map(statusValue))
    return [...values]
      .sort((a, b) => (a === missingStatusValue ? 1 : b === missingStatusValue ? -1 : a.localeCompare(b, 'th')))
      .map((value) => ({ value, label: value === missingStatusValue ? missingStatusLabel : getCaseStatusLabel(value.startsWith('review:') ? { reviewStatus: value.slice(7) } : { status: value }) }))
  }, [data])
  const filterGroups = [
    {
      key: 'risk',
      label: 'ระดับความเสี่ยง',
      options: Object.entries(riskLabels).map(([value, label]) => ({ value, label })),
    },
    { key: 'status', label: 'สถานะงาน', options: statusOptions },
  ]
  const hasFilters = Boolean(filters.risk.length || filters.status.length || filters.date !== 'all')
  const filteredData = useMemo(() => {
    if (!data) return null
    const term = query.trim().toLowerCase()
    const today = getDayKey(new Date().toISOString())
    const weekStart = getDayKey(new Date(Date.now() - 6 * 86400000).toISOString())
    const from = normalizeDate(filters.from)
    const to = normalizeDate(filters.to)
    const cases = (data.cases ?? []).filter((item) => {
      if (term && !item.id.toLowerCase().includes(term) && !item.poleId?.toLowerCase().includes(term)) return false
      if (filters.risk.length && !filters.risk.includes(item.riskLevel)) return false
      const status = statusValue(item)
      if (filters.status.length && !filters.status.includes(status)) return false
      const day = getDayKey(item.capturedAt)
      if (filters.date === 'today' && day !== today) return false
      if (filters.date === 'week' && (day < weekStart || day > today)) return false
      if (filters.date === 'custom' && (!day || (from && day < from) || (to && day > to))) return false
      return true
    }).sort((a, b) => Date.parse(b.capturedAt) - Date.parse(a.capturedAt))
    return { cases }
  }, [data, filters, query])
  const cases = filteredData?.cases ?? []

  function closeDetails() {
    setSelectedCase(null)
    if (linkedCaseId) {
      const next = new URLSearchParams(searchParams)
      next.delete('case')
      setSearchParams(next, { replace: true })
    }
  }

  async function updateStatus(status, note, photo) {
    const path = `/risk-cases/${encodeURIComponent(openedCase.id)}/status`
    let updated
    if (status === 'resolved') {
      const form = new FormData()
      form.append('status', status)
      form.append('note', note)
      form.append('photo', photo)
      updated = await apiPutForm(path, form)
    } else {
      updated = await apiPut(path, { status, note })
    }
    const changedAt = new Date().toISOString()
    setResult((current) => ({
      ...current,
      data: {
        ...current.data,
        cases: current.data.cases.map((item) => item.id === openedCase.id ? {
          ...item,
          status: updated.status,
          statusUpdatedAt: changedAt,
          statusUpdatedBy: user?.username,
          ...(status === 'resolved' ? { resolutionNote: note.trim(), resolvedAt: changedAt, hasResolutionPhoto: true, reviewStatus: 'pending', reviewNote: null, reviewedAt: null, reviewedBy: null } : {}),
        } : item),
      },
    }))
  }

  const filterButton = (
    <FilterPopover
      value={filters}
      onApply={(nextFilters) => {
        setFilters(nextFilters)
        if (searchParams.has('risk')) {
          const next = new URLSearchParams(searchParams)
          next.delete('risk')
          setSearchParams(next, { replace: true })
        }
      }}
      emptyValue={emptyFilters}
      groups={filterGroups}
      active={hasFilters}
      title="ตัวกรองรายการจุดเสี่ยง"
      ariaLabel="ตัวกรองรายการจุดเสี่ยง"
      mobile={isMobile}
      dateFilter
    />
  )

  return (
    <AppShell
      activePage="cases"
      title="รายการจุดเสี่ยง"
      query={query}
      onQueryChange={setQuery}
      searchAction={isMobile ? filterButton : undefined}
    >
      <div className="dash-grid risk-list-grid">
        <section className="dash-panel risk-list" aria-label="รายการจุดเสี่ยง">
          {isCompact ? (
            <RiskCasesMobile
              cases={cases}
              data={data}
              filter={!isMobile ? filterButton : null}
              onSelect={setSelectedCase}
            />
          ) : (
            <RiskCasesDesktop
              cases={cases}
              data={data}
              filter={filterButton}
              onSelect={setSelectedCase}
            />
          )}
          {error && <p className="dash-empty" role="alert">โหลดรายการจุดเสี่ยงไม่สำเร็จ <UiButton unstyled onClick={() => window.location.reload()}>ลองอีกครั้ง</UiButton></p>}
          {!error && !data && <p className="dash-empty" role="status">กำลังโหลดจุดเสี่ยง…</p>}
          {linkedCaseMissing && <p className="dash-empty" role="status">ไม่พบจุดเสี่ยงจากการแจ้งเตือนนี้</p>}
          {data && !cases.length && <p className="dash-empty" role="status">{query.trim() || hasFilters ? 'ไม่พบจุดเสี่ยงที่ตรงกับตัวกรอง' : 'ยังไม่มีจุดเสี่ยงที่ยืนยันแล้ว'}</p>}
          {openedCase && <RiskDetails riskCase={openedCase} onClose={closeDetails} onStatusChange={isUser ? updateStatus : undefined} />}
        </section>
      </div>
    </AppShell>
  )
}
