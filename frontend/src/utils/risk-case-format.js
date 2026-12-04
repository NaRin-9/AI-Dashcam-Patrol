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

export const captureTime = new Intl.DateTimeFormat('th-TH', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'Asia/Bangkok',
})
