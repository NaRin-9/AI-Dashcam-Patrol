import UiButton from '@/components/ui/Button'
import { useMemo, useState } from 'react'
import AppShell from '@/components/layout/app-shell/AppShell'
import { useAuth } from '@/contexts/AuthContext'
import RiskMapLegend from '@/components/survey-map/RiskMapLegend'
import SurveyMap from '@/components/survey-map/SurveyMap'
import useSurvey from '@/hooks/useSurvey'
import './live-map.css'

export default function LiveMapPage() {
  const { data, error } = useSurvey()
  const { isAdminOrAbove } = useAuth()
  const [query, setQuery] = useState('')
  const term = query.trim().toLowerCase()
  const visibleData = useMemo(() => {
    if (!data || !term) return data
    return { ...data, cases: data.cases.filter((item) => item.id.toLowerCase().includes(term)) }
  }, [data, term])
  const hasTracks = isAdminOrAbove && data?.tracks?.some((track) => track.points.length >= 2)

  return (
    <AppShell activePage="map" title="แผนที่จุดเสี่ยง" query={query} onQueryChange={setQuery}>
      <section className="dash-panel dash-map dash-expanded-map" aria-label="แผนที่จุดเสี่ยง">
        <SurveyMap data={visibleData} showTracks={isAdminOrAbove} />
        <RiskMapLegend showTracks={hasTracks} />
        {term && visibleData && <p role="status" className="live-map-status">
          {visibleData.cases.length ? `พบ ${visibleData.cases.length} จุด` : 'ไม่พบจุดเสี่ยงที่ตรงกับรหัสนี้'}
        </p>}
        {error && <p className="live-map-status" role="alert">โหลดข้อมูลแผนที่ไม่สำเร็จ <UiButton unstyled onClick={() => window.location.reload()}>ลองอีกครั้ง</UiButton></p>}
      </section>
    </AppShell>
  )
}
