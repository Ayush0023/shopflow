import { Banknote, CreditCard, Tag } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import AddressForm from '../components/AddressForm.jsx'
import { Empty, Spinner } from '../components/Common.jsx'
import { api } from '../lib/api.js'
import { money } from '../lib/format.js'
import { useStore } from '../lib/store.jsx'

export default function CheckoutPage() {
  const { cart, refreshCart, toast } = useStore()
  const navigate = useNavigate()
  const [addresses, setAddresses] = useState(null)
  const [addressId, setAddressId] = useState(null)
  const [adding, setAdding] = useState(false)
  const [method, setMethod] = useState('cod')
  const [code, setCode] = useState('')
  const [quote, setQuote] = useState(null)
  const [couponError, setCouponError] = useState('')
  const [coupons, setCoupons] = useState([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    api.addresses().then((list) => {
      setAddresses(list)
      setAddressId(list.find((a) => a.is_default)?.id ?? list[0]?.id ?? null)
      setAdding(list.length === 0)
    })
    api.coupons().then(setCoupons).catch(() => {})
    api.quote('').then(setQuote).catch(() => {})
  }, [cart.total])

  if (!cart.items.length) return <div className="container"><Empty title="Nothing to check out" action={<Link className="btn btn-primary" to="/">Go shopping</Link>} /></div>
  if (!addresses) return <div className="container"><Spinner /></div>

  const applyCoupon = async (value = code) => {
    setCouponError('')
    try {
      const q = await api.quote(value)
      setQuote(q)
      setCode(q.coupon)
      if (q.coupon) toast(`Coupon ${q.coupon} applied`)
    } catch (e) {
      setCouponError(e.message)
    }
  }

  const removeCoupon = async () => {
    setCode('')
    setQuote(await api.quote(''))
  }

  const place = async () => {
    setBusy(true)
    setError('')
    try {
      const order = await api.checkout({ address_id: addressId, payment_method: method, coupon_code: quote?.coupon || '' })
      await refreshCart()
      navigate(method === 'cod' ? `/orders/${order.number}?placed=1` : `/pay/${order.number}`)
    } catch (e) {
      setError(e.message)
      refreshCart()
    } finally {
      setBusy(false)
    }
  }

  const totals = quote || { subtotal: cart.subtotal, discount: '0.00', delivery_fee: cart.delivery_fee, total: cart.total }

  return (
    <div className="container">
      <h1>Checkout</h1>
      <div className="two-col">
        <div className="stack">
          <section className="card pad">
            <h2>1. Delivery address</h2>
            {addresses.length > 0 && (
              <div className="options" role="radiogroup" aria-label="Delivery address">
                {addresses.map((a) => (
                  <label key={a.id} className={`option ${addressId === a.id ? 'on' : ''}`}>
                    <input type="radio" name="address" checked={addressId === a.id} onChange={() => setAddressId(a.id)} />
                    <span><b>{a.full_name}</b> · {a.phone}<br /><span className="muted small">{a.line1}{a.line2 ? `, ${a.line2}` : ''}, {a.city}, {a.state} {a.pincode}</span></span>
                  </label>
                ))}
              </div>
            )}
            {adding ? (
              <AddressForm
                onSaved={(a) => { setAddresses((l) => [...l, a]); setAddressId(a.id); setAdding(false) }}
                onCancel={addresses.length ? () => setAdding(false) : null}
              />
            ) : (
              <button className="btn btn-ghost btn-sm" onClick={() => setAdding(true)}>+ Add a new address</button>
            )}
          </section>

          <section className="card pad">
            <h2>2. Payment</h2>
            <div className="options" role="radiogroup" aria-label="Payment method">
              <label className={`option ${method === 'cod' ? 'on' : ''}`}>
                <input type="radio" name="pay" checked={method === 'cod'} onChange={() => setMethod('cod')} />
                <Banknote size={20} aria-hidden="true" />
                <span><b>Cash on delivery</b><br /><span className="muted small">Pay when the order reaches you.</span></span>
              </label>
              <label className={`option ${method === 'demo_online' ? 'on' : ''}`}>
                <input type="radio" name="pay" checked={method === 'demo_online'} onChange={() => setMethod('demo_online')} />
                <CreditCard size={20} aria-hidden="true" />
                <span><b>Online payment (demo)</b><br /><span className="muted small">A pretend payment screen. No real money, no card details.</span></span>
              </label>
            </div>
          </section>
        </div>

        <aside className="card pad summary">
          <h2>Order summary</h2>
          {cart.items.map((i) => (
            <div key={i.id} className="sum-row small"><span>{i.quantity} × {i.product.name}</span><span>{money(i.line_total)}</span></div>
          ))}
          <hr />
          <form className="coupon" onSubmit={(e) => { e.preventDefault(); applyCoupon() }}>
            <label className="sr-only" htmlFor="coupon">Coupon code</label>
            <Tag size={16} aria-hidden="true" />
            <input id="coupon" className="input" placeholder="Coupon code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} disabled={!!quote?.coupon} />
            {quote?.coupon ? <button type="button" className="btn btn-ghost btn-sm" onClick={removeCoupon}>Remove</button> : <button className="btn btn-ghost btn-sm" disabled={!code}>Apply</button>}
          </form>
          {couponError && <p className="field-error">{couponError}</p>}
          {!quote?.coupon && coupons.length > 0 && (
            <div className="coupon-list">
              {coupons.map((c) => (
                <button key={c.code} className="coupon-pill" onClick={() => applyCoupon(c.code)}><b>{c.code}</b> <span className="muted small">{c.description}</span></button>
              ))}
            </div>
          )}
          <div className="sum-row"><span>Subtotal</span><span>{money(totals.subtotal)}</span></div>
          {Number(totals.discount) > 0 && <div className="sum-row good"><span>Coupon {quote.coupon}</span><span>−{money(totals.discount)}</span></div>}
          <div className="sum-row"><span>Delivery</span><span>{Number(totals.delivery_fee) ? money(totals.delivery_fee) : 'Free'}</span></div>
          <div className="sum-row total"><span>Total</span><span>{money(totals.total)}</span></div>
          {error && <p className="field-error">{error}</p>}
          <button className="btn btn-primary btn-block" disabled={!addressId || busy} onClick={place}>
            {method === 'cod' ? 'Place order' : 'Continue to payment'}
          </button>
          {!addressId && <p className="small muted">Add a delivery address to continue.</p>}
        </aside>
      </div>
    </div>
  )
}
