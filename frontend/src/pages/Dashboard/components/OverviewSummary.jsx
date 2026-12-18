import StatCards from '@/components/ui/StatCards'
import { riskLabels } from '@/utils/risk-case-format'

const bkkDateKey = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Bangkok',
})

export default function OverviewSummary({ cases, videos = null, riskCasesLink = '/risk-cases' }) {
  const todayKey = bkkDateKey.format(new Date())
  const todayCount = cases
    ? cases.filter((item) => item.capturedAt && bkkDateKey.format(new Date(item.capturedAt)) === todayKey).length
    : 0

  const touchingCount = cases?.filter((item) => item.riskLevel === 'touching').length
  const nearCount = cases?.filter((item) => item.riskLevel === 'near').length

  const pendingVideos = videos
    ? videos.filter((video) => video.status === 'queued' || video.status === 'processing').length
    : 0
  const failedVideos = videos?.filter(video => video.status === 'failed').length ?? 0
  const videoNote = videos === null
    ? 'ดูสถานะการประมวลผล'
    : pendingVideos || failedVideos
      ? [pendingVideos && `รอ/กำลังประมวลผล ${pendingVideos} ไฟล์`, failedVideos && `ล้มเหลว ${failedVideos} ไฟล์`].filter(Boolean).join(' · ')
      : videos.length > 0
        ? 'ประมวลผลครบแล้ว'
        : 'ยังไม่มีวิดีโอที่อัปโหลด'

  const metrics = [
    {
      key: 'total',
      kind: 'total',
      icon: 'pin',
      label: 'จุดเสี่ยงที่ยืนยันแล้ว',
      count: cases?.length,
      unit: 'จุด',
      note: todayCount > 0 ? `วันนี้เพิ่ม ${todayCount.toLocaleString('th-TH')} จุด` : 'รายการจากการสำรวจทั้งหมด',
      to: riskCasesLink,
    },
    {
      key: 'touching',
      kind: 'level',
      level: 'touching',
      icon: 'alert',
      label: riskLabels.touching,
      count: touchingCount,
      unit: 'จุด',
      note: 'เร่งด่วน · ต้องตรวจสอบทันที',
      to: riskCasesLink && `${riskCasesLink}?risk=touching`,
    },
    {
      key: 'near',
      kind: 'level',
      level: 'near',
      icon: 'near',
      label: riskLabels.near,
      count: nearCount,
      unit: 'จุด',
      note: 'เฝ้าระวัง · วางแผนตัดแต่ง',
      to: riskCasesLink && `${riskCasesLink}?risk=near`,
    },
    {
      key: 'videos',
      kind: 'videos',
      icon: 'video',
      label: 'วิดีโอของฉัน',
      count: videos?.length,
      unit: 'ไฟล์',
      note: videoNote,
      to: '/my-videos',
    },
  ]

  return <StatCards items={metrics} label="ยอดสรุปภาพรวม" />
}
