import UserIcon from '@/components/ui/UserIcon'
import { Link } from '@/routes/router'
import './stat-cards.css'

function StatCard({ kind = 'default', level, icon, label, count, unit, note, to }) {
  return (
    <div className={`dash-stat dash-stat-${kind}`} data-risk-level={level}>
      <dt>
        {to ? <Link to={to} className="dash-stat-link">{label}</Link> : <span>{label}</span>}
        {icon && <span className="dash-stat-icon" aria-hidden="true"><UserIcon name={icon} size={18} /></span>}
      </dt>
      <dd>
        <strong>{count == null ? '—' : count.toLocaleString('th-TH')}</strong>
        {count != null && unit && <small>{unit}</small>}
      </dd>
      {note && <p className="dash-stat-note">{note}</p>}
    </div>
  )
}

export default function StatCards({ items, label }) {
  return (
    <dl className="dash-stats" aria-label={label}>
      {items.map(({ key, ...card }) => <StatCard key={key} {...card} />)}
    </dl>
  )
}
