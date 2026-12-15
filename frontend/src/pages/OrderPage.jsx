import { CheckCircle2, ChevronLeft, FileText } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { Badge, Empty, Spinner } from '../components/Common.jsx'
import { api, openInvoice } from '../lib/api.js'
import { date, money } from '../lib/format.js'
import { useStore } from '../lib/store.jsx'

const STEPS = ['confirmed', 'packed', 'shipped', 'delivered']

export default function OrderPage() {
  const { number } = useParams()
  const [params] = useSearchParams()
  const { toast, user } = useStore()
  const [order, setOrder] = useState(null)
  const [error, setError] = useState('')
  const [confirming, setConfirming] = useState(false)

  useEffect(() => { api.order(number).then(setOrder).catch((e) => setError(e.message)) }, [number])

  if (error) return <div className="container"><Empty title="Order not found">{error}</Empty></div>
  if (!order) return <div className="container"><Spinner /></div>

  const reached = STEPS.indexOf(order.status)
  const cancel = async () => {
    try {
      setOrder(await api.cancel(number))
      toast('Order cancelled')
    } catch (e) {
      toast(e.message, 'bad')
    } finally {
      setConfirming(false)
    }
  }
  const mine = order.customer === user?.email

  return (
    <div className="container">
      <Link to="/orders" className="back"><ChevronLeft size={16} /> All orders</Link>
      {params.get('placed') && order.status !== 'cancelled' && (
        <div className="banner card"><CheckCircle2 size={22} /> <div><b>Order placed.</b> We've sent a confirmation email (in this demo it prints in the server window).</div></div>
      )}
      <div className="order-head">
        <div>
          <h1>Order {order.number}</h1>
          <p className="muted">Placed on {date(order.created_at, true)} · {order.payment_method_label}</p>
        </div>
        <Badge status={order.status} label={order.status_label} />
      </div>

      {order.status !== 'cancelled' && order.status !== 'pending' && (
        <ol className="tracker" aria-label="Order progress">
          {STEPS.map((s, i) => <li key={s} className={i <= reached ? 'done' : ''}><span className="dot" />{s[0].toUpperCase() + s.slice(1)}</li>)}
        </ol>
      )}
      {order.status === 'pending' && mine && (
        <div className="banner card warn"><div>Waiting for payment.</div><Link className="btn btn-primary btn-sm" to={`/pay/${order.number}`}>Pay now (demo)</Link></div>
      )}

      <div className="two-col">
        <div className="stack">
          <section className="card pad">
            <h2>Items</h2>
            {order.items.map((i) => (
              <div key={i.id} className="sum-row">
                <span>{i.quantity} × {i.product_slug ? <Link to={`/product/${i.product_slug}`}>{i.product_name}</Link> : i.product_name}</span>
                <span>{money(i.line_total)}</span>
              </div>
            ))}
            <hr />
            <div className="sum-row"><span>Subtotal</span><span>{money(order.subtotal)}</span></div>
            {Number(order.discount) > 0 && <div className="sum-row good"><span>Coupon {order.coupon_code}</span><span>−{money(order.discount)}</span></div>}
            <div className="sum-row"><span>Delivery</span><span>{Number(order.delivery_fee) ? money(order.delivery_fee) : 'Free'}</span></div>
            <div className="sum-row total"><span>Total</span><span>{money(order.total)}</span></div>
            <p className="small muted">Payment: {order.payment_status}{order.payment_reference ? ` (${order.payment_reference})` : ''}</p>
          </section>
          <section className="card pad">
            <h2>History</h2>
            <ol className="timeline">
              {order.events.map((e, i) => (
                <li key={i}><b>{e.label}</b> <span className="muted small">{date(e.created_at, true)}</span><div className="small muted">{e.note}</div></li>
              ))}
            </ol>
          </section>
        </div>
        <aside className="stack">
          <section className="card pad">
            <h2>Delivery to</h2>
            <p><b>{order.ship_name}</b><br /><span style={{ whiteSpace: 'pre-line' }}>{order.ship_address}</span><br />PIN {order.ship_pincode} · {order.ship_phone}</p>
          </section>
          <button className="btn btn-ghost btn-block" onClick={() => openInvoice(order.number)}><FileText size={16} /> Invoice</button>
          {order.can_cancel && mine && (confirming ? (
            <div className="card pad">
              <p>Cancel this order? {order.payment_status === 'paid' ? 'Your demo payment will be refunded.' : ''}</p>
              <div className="row-actions">
                <button className="btn btn-danger" onClick={cancel}>Yes, cancel</button>
                <button className="btn btn-ghost" onClick={() => setConfirming(false)}>Keep order</button>
              </div>
            </div>
          ) : (
            <button className="btn btn-ghost btn-block danger-text" onClick={() => setConfirming(true)}>Cancel order</button>
          ))}
        </aside>
      </div>
    </div>
  )
}
