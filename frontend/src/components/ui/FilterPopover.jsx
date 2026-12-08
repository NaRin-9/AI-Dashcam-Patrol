import UiButton from '@/components/ui/Button'
import { useId, useState } from 'react'
import { ConfigProvider, DatePicker, Popover, theme } from 'antd'
import dayjs from 'dayjs'
import { Funnel } from 'lucide-react'
import { useAppearance } from '@/contexts/AppearanceContext'
import './filter-popover.css'

const bangkokDay = () => dayjs(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()))
const rangePresets = [
  { label: 'วันนี้', value: () => [bangkokDay(), bangkokDay()] },
  ...[7, 14, 30].map((days) => ({ label: `${days} วันล่าสุด`, value: () => [bangkokDay().subtract(days - 1, 'day'), bangkokDay()] })),
]

// Groups supply their own options; the parent owns filtering and dependencies.
export default function FilterPopover({ value, onApply, emptyValue, groups, active, title = 'ตัวกรอง', ariaLabel = 'ตัวกรอง', mobile = false, onGroupChange, dateFilter = false }) {
  const resolvedTheme = useAppearance()?.resolvedTheme
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState(value)
  const [search, setSearch] = useState('')
  const dateName = useId()

  function toggle(group, option) {
    setDraft((current) => {
      const selected = current[group].includes(option) ? current[group].filter((item) => item !== option) : [...current[group], option]
      const next = { ...current, [group]: selected }
      return onGroupChange ? onGroupChange(next, group) : next
    })
  }

  const text = search.trim().toLowerCase()
  const dateOptions = [{ value: 'all', label: 'ทั้งหมด' }, { value: 'today', label: 'วันนี้' }, { value: 'week', label: '7 วันล่าสุด' }, { value: 'custom', label: 'กำหนดเอง' }]
  const invalidDates = dateFilter && draft.date === 'custom' && draft.from && draft.to && draft.from > draft.to
  const content = <div className="shared-filter-form">
    <strong className="shared-filter-title">{title}</strong>
    <input className="shared-filter-search" type="search" aria-label="ค้นหาตัวเลือกตัวกรอง" placeholder="ค้นหาตัวเลือก" value={search} onChange={(event) => setSearch(event.target.value)} />
    <div className="shared-filter-scroll">
      {groups.map(({ key, label, options }) => {
        const matches = (typeof options === 'function' ? options(draft) : options).filter((option) => option.label.toLowerCase().includes(text))
        return matches.length > 0 && <fieldset key={key}><legend>{label}</legend><div className="shared-filter-options">{matches.map((option) => (
          <label key={option.value}><input type="checkbox" checked={draft[key].includes(option.value)} onChange={() => toggle(key, option.value)} /> {option.label}</label>
        ))}</div></fieldset>
      })}
      {dateFilter && (!text || 'ช่วงวันที่ วันนี้ 7 วันล่าสุด กำหนดเอง'.includes(text)) && <fieldset><legend>ช่วงวันที่</legend>
        <div className="shared-filter-options">{dateOptions.map((option) => <label key={option.value}><input type="radio" name={dateName} checked={draft.date === option.value} onChange={() => setDraft((current) => ({ ...current, date: option.value }))} /> {option.label}</label>)}</div>
        {draft.date === 'custom' && <div className="shared-filter-dates">
          <DatePicker.RangePicker aria-label={['วันที่เริ่มต้น', 'วันที่สิ้นสุด']} allowEmpty={[true, true]} format="YYYY-MM-DD" presets={rangePresets} value={draft.from || draft.to ? [draft.from ? dayjs(draft.from) : null, draft.to ? dayjs(draft.to) : null] : null} onChange={(_, dates) => setDraft((current) => ({ ...current, from: dates?.[0] || '', to: dates?.[1] || '' }))} />
          {invalidDates && <span role="alert">วันเริ่มต้นต้องไม่เกินวันสิ้นสุด</span>}
        </div>}
      </fieldset>}
    </div>
    <div className="shared-filter-footer">
      <UiButton unstyled type="button" className="shared-filter-clear" onClick={() => setDraft(emptyValue())}>ล้างตัวกรอง</UiButton>
      <UiButton unstyled type="button" className="shared-filter-apply" disabled={Boolean(invalidDates)} onClick={() => { onApply(draft); setOpen(false) }}>ใช้ตัวกรอง</UiButton>
    </div>
  </div>

  return (
    <ConfigProvider theme={{ algorithm: resolvedTheme === 'dark' ? theme.darkAlgorithm : theme.defaultAlgorithm }}>
      <span className={mobile ? 'shared-filter-mobile' : 'shared-filter-desktop'}>
        <Popover trigger="click" placement="bottomRight" open={open} onOpenChange={(next) => { if (next) { setDraft(value); setSearch('') } setOpen(next) }} content={content}>
          <UiButton unstyled type="button" className="shared-filter-button" aria-label={ariaLabel} aria-expanded={open} data-active={active}>
            <Funnel size={20} aria-hidden="true" /><span>ตัวกรอง</span>
          </UiButton>
        </Popover>
      </span>
    </ConfigProvider>
  )
}
