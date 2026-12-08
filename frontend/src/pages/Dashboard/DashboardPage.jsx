import UiButton from '@/components/ui/Button'
import { useEffect, useRef, useState } from 'react'
import RiskMapPanel from './components/RiskMapPanel'
import GreetingBanner from '@/components/layout/app-shell/GreetingBanner'
import AppShell from '@/components/layout/app-shell/AppShell'
import useSurvey from '@/hooks/useSurvey'
import { apiGet } from '@/services/api'
import { useAuth } from '@/contexts/AuthContext'
import OverviewCaseList from './components/OverviewCaseList'
import OverviewSummary from './components/OverviewSummary'
import './dashboard-overview.css'

const recentCaseLimit = 5

export default function DashboardPage() {
  const { isAdmin } = useAuth()
  const { data, error } = useSurvey()
  const [videos, setVideos] = useState(null)
  const [query, setQuery] = useState('')
  const term = query.trim().toLowerCase()
  const [selection, setSelection] = useState(null)
  const mapPanel = useRef(null)
  const isSearching = Boolean(term)
  const cases = data?.cases ?? []
  const matches = cases
    .filter((item) => item.id.toLowerCase().includes(term))
    .sort((a, b) => Date.parse(b.capturedAt) - Date.parse(a.capturedAt))
  const visibleCases = isSearching ? matches : matches.slice(0, recentCaseLimit)

  useEffect(() => {
    const request = new AbortController()
    apiGet('/videos', { signal: request.signal })
      .then((res) => {
        if (!request.signal.aborted) setVideos(res.videos ?? [])
      })
      .catch(() => {
        if (!request.signal.aborted) setVideos(null)
      })
    return () => request.abort()
  }, [])

  useEffect(() => {
    if (selection) mapPanel.current?.scrollIntoView({ block: 'nearest' })
  }, [selection])

  // Keep the map mounted when search puts the case list first in reading order.
  const map = <RiskMapPanel key="map" data={data} selection={selection} panelRef={mapPanel} />
  const caseList = (
    <OverviewCaseList
      key="cases"
      cases={visibleCases}
      total={data ? cases.length : null}
      error={error}
      isSearching={isSearching}
      showAllLink={!isAdmin}
      onSelect={(id) => setSelection({ id })}
    />
  )

  return (
    <AppShell activePage="overview" title="ภาพรวม" query={query} onQueryChange={setQuery}>
      {error && (
        <div className="overview-error" role="alert">
          <span>โหลดข้อมูลจุดเสี่ยงไม่สำเร็จ</span>
          <UiButton unstyled type="button" onClick={() => window.location.reload()}>ลองอีกครั้ง</UiButton>
        </div>
      )}
      <GreetingBanner searching={isSearching} />
      <OverviewSummary cases={data ? cases : null} videos={videos} riskCasesLink={isAdmin ? '/live-map' : '/risk-cases'} />
      <div className="dash-grid overview-grid" data-searching={isSearching}>
        {isSearching ? [caseList, map] : [map, caseList]}
      </div>
    </AppShell>
  )
}
