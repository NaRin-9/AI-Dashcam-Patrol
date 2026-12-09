const dayKey = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' })
const dateLabel = new Intl.DateTimeFormat('th-TH', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Bangkok' })

export function groupCasesByDate(cases) {
  const today = dayKey.format(new Date())
  const yesterday = dayKey.format(new Date(Date.now() - 86400000))
  const groups = []

  for (const item of cases) {
    const date = item.capturedAt ? new Date(item.capturedAt) : null
    const valid = date && !Number.isNaN(date.getTime())
    const key = valid ? dayKey.format(date) : 'unknown'
    const last = groups.at(-1)
    if (last?.key === key) {
      last.items.push(item)
    } else {
      const label = key === today ? 'วันนี้' : key === yesterday ? 'เมื่อวาน' : valid ? dateLabel.format(date) : 'ไม่ทราบวันที่ตรวจพบ'
      groups.push({ key, label, items: [item] })
    }
  }

  return groups
}
