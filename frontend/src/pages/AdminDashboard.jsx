import { ExternalLink } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Badge, Empty, Spinner } from '../components/Common.jsx'
import { api, DEMO } from '../lib/api.js'
import { date, money } from '../lib/format.js'
import { useStore } from '../lib/store.jsx'

const NEXT = { pending: null, confirmed: 'packed', packed: 'shipped', shipped: 'delivered' }

export default function AdminDashboard() {
  const { user, toast } = useStore()
  const [stats, setStats] = useState(null)
  const [orders, setOrders] = useState(null)
  const [filter, setFilter] = useState('')

  const load = useCallback(() => {
    api.dashboard().then(setStats).catch(() => {})
    api.orders({ all: 1, status: filter }).then(setOrders).catch(() => {})
  }, [filter])
  useEffect(() => { if (user?.is_staff) load() }, [user, load])

  if (!user?.is_staff) return <div className="container"><Empty title="Shop admins only">Log in with the admin account to see the dashboard.</Empty></div>
  if (!stats || !orders) return <div className="container"><Spinner /></div>

  const move = async (o, status) => {
    try {
      await api.setStatus(o.number, status)
      toast(`${o.number} marked ${status}`)
      load()
    } catch (e) {
      toast(e.message, 'bad')
    }
  }
  const maxRev = Math.max(1, ...stats.last_7_days.map((d) => Number(d.revenue)))

  return (
    <div className="container">
      <div className="order-head">
        <h1>Shop dashboard</h1>
        {!DEMO && <a className="btn btn-ghost btn-sm" href="/admin/" target="_blank" rel="noreferrer">Django admin <ExternalLink size={14} /></a>}
      </div>
      <div className="kpis">
        <div className="card pad kpi"><span className="muted small">Revenue</span><b>{money(stats.revenue)}</b></div>
        <div className="card pad kpi"><span className="muted small">Orders</span><b>{stats.orders}</b></div>
        <div className="card pad kpi"><span className="muted small">Customers</span><b>{stats.customers}</b></div>
        <div className="card pad kpi"><span className="muted small">Average order</span><b>{money(stats.avg_order_value)}</b></div>
      </div>
      <div className="two-col even">
        <section className="card pad">
          <h2>Revenue, last 7 days</h2>
          <div className="bars" role="img" aria-label={`Revenue by day: ${stats.last_7_days.map((d) => `${d.date} ${money(d.revenue)}`).join(', ')}`}>
            {stats.last_7_days.map((d) => (
              <div key={d.date} className="bar-col">
                <div className="bar" style={{ height: `${(Number(d.revenue) / maxRev) * 100}%` }} title={`${money(d.revenue)}, ${d.orders} orders`} />
                <span className="small muted">{new Date(d.date).toLocaleDateString('en-IN', { weekday: 'short' })}</span>
              </div>
            ))}
          </div>
        </section>
        <section className="card pad">
          <h2>Low stock</h2>
          {stats.low_stock.length === 0 ? <p className="muted">All products are well stocked.</p> : stats.low_stock.map((p) => (
            <div key={p.slug} className="sum-row"><Link to={`/product/${p.slug}`}>{p.name}</Link><span className={p.stock ? 'stock-low' : 'stock-out'}>{p.stock} left</span></div>
          ))}
          <h2 className="mt">Top sellers</h2>
          {stats.top_products.map((p) => <div key={p.product_name} className="sum-row"><span>{p.product_name}</span><span className="muted">{p.units} sold</span></div>)}
        </section>
      </div>
      <section className="card pad section">
        <div className="order-head">
          <h2>Orders</h2>
          <label><span className="sr-only">Filter by status</span>
            <select className="select" value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="">All statuses</option>
              {Object.keys(stats.status_counts).map((s) => <option key={s} value={s}>{s} ({stats.status_counts[s]})</option>)}
            </select>
          </label>
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Order</th><th>Date</th><th>Status</th><th>Payment</th><th className="n">Total</th><th>Action</th></tr></thead>
            <tbody>
              {orders.results.map((o) => (
                <tr key={o.number}>
                  <td><Link to={`/orders/${o.number}`}>{o.number}</Link></td>
                  <td className="muted">{date(o.created_at)}</td>
                  <td><Badge status={o.status} label={o.status_label} /></td>
                  <td className="muted">{o.payment_method === 'cod' ? 'COD' : 'Online'} · {o.payment_status}</td>
                  <td className="n">{money(o.total)}</td>
                  <td>{NEXT[o.status] && <button className="btn btn-ghost btn-sm" onClick={() => move(o, NEXT[o.status])}>Mark {NEXT[o.status]}</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}
