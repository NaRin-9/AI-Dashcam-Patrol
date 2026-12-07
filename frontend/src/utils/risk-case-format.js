export const riskLabels = {
  near: 'ใกล้แนวสายไฟ',
  touching: 'สัมผัสแนวสายไฟ',
}

export const riskStatusLabels = {
  open: 'รอดำเนินการ',
  in_progress: 'กำลังดำเนินการ',
  resolved: 'ดำเนินการแล้ว',
}

export function getRiskStatusLabel(status) {
  return riskStatusLabels[status] ?? status ?? 'ยังไม่มีข้อมูล'
}

export function getCaseStatusLabel(riskCase) {
  if (riskCase.reviewStatus === 'approved') return 'เสร็จสิ้น (ตรวจรับแล้ว)'
  if (riskCase.reviewStatus === 'rework') return 'ส่งกลับแก้ไข'
  if (riskCase.reviewStatus === 'pending') return 'รอตรวจรับงาน'
  return getRiskStatusLabel(riskCase.status ?? riskCase.statusLabel)
}

export const captureTime = new Intl.DateTimeFormat('th-TH', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Bangkok',
})
