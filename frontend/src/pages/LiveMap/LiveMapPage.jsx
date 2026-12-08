import UiButton from '@/components/ui/Button'
import { useMemo, useState } from 'react'
import AppShell from '@/components/layout/app-shell/AppShell'
import { useAuth } from '@/contexts/AuthContext'
import RiskMapLegend from '@/components/survey-map/RiskMapLegend'
import SurveyMap from '@/components/survey-map/SurveyMap'
import useSurvey from '@/hooks/useSurvey'
import { useSearchParams } from '@/routes/router'
import { riskLabels } from '@/utils/risk-case-format'
import './live-map.css'

export default function LiveMapPage() {
  const { data, error } = useSurvey()
  const { isAdminOrAbove } = useAuth()
  const [query, setQuery] = useState('')
  const [searchParams] = useSearchParams()
  const risk = searchParams.get('risk')
  const activeRisk = risk === 'touching' || risk === 'near' ? risk : null
  const term = query.trim().toLowerCase()
  const visibleData = useMemo(() => {
    if (!data || (!term && !activeRisk)) return data
    return { ...data, cases: data.cases.filter((item) =>
      (!activeRisk || item.riskLevel === activeRisk) && (!term || item.id.toLowerCase().includes(term))) }
  }, [data, term, activeRisk])
  const hasTracks = isAdminOrAbove && data?.tracks?.some((track) => track.points.length >= 2)

  return (
    <AppShell activePage="map" title="แผนที่จุดเสี่ยง" query={query} onQueryChange={setQuery}>
      <section className="dash-panel dash-map dash-expanded-map" aria-label="แผนที่จุดเสี่ยง">
        <SurveyMap data={visibleData} showTracks={isAdminOrAbove} />
        <RiskMapLegend showTracks={hasTracks} />
        {(term || activeRisk) && visibleData && <p role="status" className="live-map-status">
          {visibleData.cases.length
            ? `พบ ${visibleData.cases.length} จุด${activeRisk ? ` · ${riskLabels[activeRisk]}` : ''}`
            : 'ไม่พบจุดเสี่ยงที่ตรงกับตัวกรอง'}
        </p>}
        {error && <p className="live-map-status" role="alert">โหลดข้อมูลแผนที่ไม่สำเร็จ <UiButton unstyled onClick={() => window.location.reload()}>ลองอีกครั้ง</UiButton></p>}
      </section>
    </AppShell>
  )
}
