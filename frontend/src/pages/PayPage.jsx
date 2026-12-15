import { Lock } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Empty, Spinner } from '../components/Common.jsx'
import { api } from '../lib/api.js'
import { money } from '../lib/format.js'
import { useStore } from '../lib/store.jsx'

/** A pretend payment page. It never asks for card details and no money moves. */
export default function PayPage() {
  const { number } = useParams()
  const navigate = useNavigate()
  const { toast } = useStore()
  const [order, setOrder] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => { api.order(number).then(setOrder).catch((e) => setError(e.message)) }, [number])

  if (error) return <div className="container"><Empty title="Order not found">{error}</Empty></div>
  if (!order) return <div className="container"><Spinner /></div>
  if (order.payment_status === 'paid' || order.status !== 'pending') {
    return <div className="container"><Empty title="Nothing to pay" action={<Link className="btn btn-primary" to={`/orders/${number}`}>View order</Link>}>This order doesn't need a payment.</Empty></div>
  }

  const pay = async () => {
    setBusy(true)
    try {
      await api.pay(number)
      toast('Payment successful (demo)')
      navigate(`/orders/${number}?placed=1`)
    } catch (e) {
      setError(e.message)
      setBusy(false)
    }
  }

  return (
    <div className="container narrow">
      <div className="card pad pay-card">
        <p className="eyebrow"><Lock size={14} /> Demo payment</p>
        <h1>{money(order.total)}</h1>
        <p className="muted">Order {order.number}. This is a practice screen: pressing the button marks the order paid. No card, UPI or bank details are asked, and no money is taken.</p>
        <button className="btn btn-primary btn-block" onClick={pay} disabled={busy}>{busy ? 'Processing…' : `Pay ${money(order.total)} (demo)`}</button>
        <Link className="btn btn-ghost btn-block" to={`/orders/${number}`}>Pay later</Link>
        <p className="small muted">Unpaid demo orders are cancelled automatically after 24 hours.</p>
      </div>
    </div>
  )
}
