const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })
const inrPaise = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2 })

/** "2499.00" -> "₹2,499"; keeps paise only when there are any. */
export function money(value) {
  const n = Number(value || 0)
  return Number.isInteger(n) ? inr.format(n) : inrPaise.format(n)
}

export function date(value, withTime = false) {
  const d = new Date(value)
  return d.toLocaleDateString('en-IN', {
    day: 'numeric', month: 'short', year: 'numeric',
    ...(withTime ? { hour: 'numeric', minute: '2-digit' } : {}),
  })
}

export const STATUS_TONE = {
  pending: 'warn', confirmed: 'info', packed: 'info', shipped: 'info', delivered: 'ok', cancelled: 'bad',
}
