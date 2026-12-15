import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Badge, Empty, Spinner } from '../components/Common.jsx'
import { api } from '../lib/api.js'
import { date, money } from '../lib/format.js'

export default function OrdersPage() {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => { api.orders().then(setData).catch((e) => setError(e.message)) }, [])

  if (error) return <div className="container"><Empty title="Couldn't load orders">{error}</Empty></div>
  if (!data) return <div className="container"><Spinner /></div>
  if (!data.results.length) return <div className="container"><Empty title="No orders yet" action={<Link className="btn btn-primary" to="/">Start shopping</Link>} /></div>

  return (
    <div className="container">
      <h1>My orders</h1>
      <div className="stack">
        {data.results.map((o) => (
          <Link key={o.number} to={`/orders/${o.number}`} className="order-row card">
            <div className="grow">
              <div className="small muted">{o.number} · {date(o.created_at)}</div>
              <div><b>{o.first_item}</b>{o.item_count > 1 ? <span className="muted"> and {o.item_count - 1} more</span> : null}</div>
            </div>
            <Badge status={o.status} label={o.status_label} />
            <div className="line-total">{money(o.total)}</div>
          </Link>
        ))}
      </div>
    </div>
  )
}
