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
  const [pendingAiReviews, setPendingAiReviews] = useState(null)
  const [pendingCaseReviews, setPendingCaseReviews] = useState(null)
  const [query, setQuery] = useState('')
  const term = query.trim().toLowerCase()
  const [selection, setSelection] = useState(null)
  const mapPanel = useRef(null)
  const isSearching = Boolean(term)
  const cases = data?.cases ?? []
  const matches = cases
    .filter((item) => item.id.toLowerCase().includes(term) || item.poleId?.toLowerCase().includes(term))
    .sort((a, b) => Date.parse(b.capturedAt) - Date.parse(a.capturedAt))
  const visibleCases = isSearching ? matches : matches.slice(0, recentCaseLimit)

  useEffect(() => {
    const request = new AbortController()
    const { signal } = request
    Promise.resolve(apiGet('/videos', { signal }))
      .then((res) => {
        if (!signal.aborted) setVideos(res?.videos ?? [])
      })
      .catch(() => {
        if (!signal.aborted) setVideos(null)
      })
    if (isAdmin) {
      Promise.resolve(apiGet('/reviews', { signal }))
        .then((res) => {
          if (!signal.aborted) setPendingAiReviews(res?.items?.length ?? 0)
        })
        .catch(() => {
          if (!signal.aborted) setPendingAiReviews(null)
        })
      Promise.resolve(apiGet('/risk-cases', { signal }))
        .then((res) => {
          if (!signal.aborted) {
            setPendingCaseReviews((res?.cases ?? []).filter((item) => item.reviewStatus === 'pending').length)
          }
        })
        .catch(() => {
          if (!signal.aborted) setPendingCaseReviews(null)
        })
    }
    return () => request.abort()
  }, [isAdmin])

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
      <OverviewSummary
        cases={data ? cases : null}
        videos={videos}
        isAdmin={isAdmin}
        pendingAiReviews={pendingAiReviews}
        pendingCaseReviews={pendingCaseReviews}
        riskCasesLink={isAdmin ? '/live-map' : '/risk-cases'}
      />
      <div className="dash-grid overview-grid" data-searching={isSearching}>
        {isSearching ? [caseList, map] : [map, caseList]}
      </div>
    </AppShell>
  )
}
