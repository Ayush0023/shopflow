import { Star } from 'lucide-react'
import { STATUS_TONE } from '../lib/format.js'

export function Stars({ value, count, size = 14 }) {
  if (value == null) return <span className="muted small">No ratings yet</span>
  const full = Math.round(value)
  return (
    <span className="stars" aria-label={`Rated ${value} out of 5${count != null ? ` from ${count} reviews` : ''}`}>
      {[1, 2, 3, 4, 5].map((i) => <Star key={i} size={size} className={i <= full ? 'on' : ''} aria-hidden="true" />)}
      <span className="small muted">{value}{count != null ? ` (${count})` : ''}</span>
    </span>
  )
}

export function Badge({ status, label }) {
  return <span className={`badge tone-${STATUS_TONE[status] || 'info'}`}>{label || status}</span>
}

export function Spinner({ label = 'Loading' }) {
  return <div className="spinner" role="status"><span className="dot" /><span className="sr-only">{label}</span></div>
}

export function Empty({ title, children, action }) {
  return (
    <div className="empty card">
      <h2>{title}</h2>
      {children && <p className="muted">{children}</p>}
      {action}
    </div>
  )
}

export function Field({ label, error, children, hint }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint && !error && <span className="small muted">{hint}</span>}
      {error && <span className="field-error">{error}</span>}
    </label>
  )
}

export function Toasts({ toasts }) {
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((t) => <div key={t.id} className={`toast tone-${t.tone}`}>{t.text}</div>)}
    </div>
  )
}

export function Qty({ value, max, onChange, disabled }) {
  return (
    <div className="qty" role="group" aria-label="Quantity">
      <button type="button" aria-label="Decrease" disabled={disabled || value <= 1} onClick={() => onChange(value - 1)}>−</button>
      <span aria-live="polite">{value}</span>
      <button type="button" aria-label="Increase" disabled={disabled || value >= Math.min(max, 10)} onClick={() => onChange(value + 1)}>+</button>
    </div>
  )
}
