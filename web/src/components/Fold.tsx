import { useEffect, useState, type ReactNode } from 'react'

/** Collapsible card. Opens itself when `alert` turns true (e.g. a health problem appears). */
export default function Fold({
  title,
  summary,
  alert = false,
  defaultOpen = false,
  children,
}: {
  title: string
  summary?: ReactNode
  alert?: boolean
  defaultOpen?: boolean
  children: ReactNode
}) {
  const [open, setOpen] = useState(defaultOpen || alert)
  useEffect(() => {
    if (alert) setOpen(true)
  }, [alert])
  return (
    <section className={'card fold' + (alert ? ' fold--alert' : '')}>
      <button className="fold-head" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="label">
          {alert && <span className="fold-dot" />}
          {title}
        </span>
        <span className="fold-right">
          {!open && summary && <span className="fold-summary">{summary}</span>}
          <svg className={'chev' + (open ? ' chev--open' : '')} viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
            <path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
        </span>
      </button>
      {open && <div className="fold-body">{children}</div>}
    </section>
  )
}
