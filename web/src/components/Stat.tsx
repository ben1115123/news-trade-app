export default function Stat({
  label,
  value,
  tone,
  hint,
  big,
}: {
  label: string
  value: string
  tone?: 'pos' | 'neg' | 'warn'
  hint?: string
  big?: boolean
}) {
  return (
    <div className="stat">
      <div className="stat-label">{label}</div>
      <div className={'stat-value' + (big ? ' stat-value--big' : '') + (tone ? ' ' + tone : '')}>{value}</div>
      {hint && <div className="stat-hint">{hint}</div>}
    </div>
  )
}
