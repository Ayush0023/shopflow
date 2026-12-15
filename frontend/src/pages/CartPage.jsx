import { Trash2 } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { Empty, Qty } from '../components/Common.jsx'
import ProductArt from '../components/ProductArt.jsx'
import { money } from '../lib/format.js'
import { useStore } from '../lib/store.jsx'

export default function CartPage() {
  const { cart, setQty, removeItem, user, toast } = useStore()
  const navigate = useNavigate()

  if (!cart.items.length) {
    return <div className="container"><Empty title="Your cart is empty" action={<Link className="btn btn-primary" to="/">Start shopping</Link>}>Items you add will show up here.</Empty></div>
  }

  const left = cart.free_delivery_above - Number(cart.subtotal)
  const run = (fn) => fn().catch((e) => toast(e.message, 'bad'))

  return (
    <div className="container">
      <h1>Your cart</h1>
      <div className="two-col">
        <div className="stack">
          {cart.items.map((item) => (
            <article key={item.id} className="cart-line card">
              <ProductArt product={item.product} size="sm" />
              <div className="grow">
                <Link to={`/product/${item.product.slug}`}><h3>{item.product.name}</h3></Link>
                <div className="small muted">{money(item.product.price)} each</div>
                {item.quantity >= item.product.stock && <div className="small stock-low">That's all we have in stock</div>}
              </div>
              <Qty value={item.quantity} max={item.product.stock} onChange={(q) => run(() => setQty(item, q))} />
              <div className="line-total">{money(item.line_total)}</div>
              <button className="icon-btn" aria-label={`Remove ${item.product.name}`} onClick={() => run(() => removeItem(item))}><Trash2 size={18} /></button>
            </article>
          ))}
        </div>
        <aside className="card pad summary">
          <h2>Summary</h2>
          <div className="sum-row"><span>Items ({cart.item_count})</span><span>{money(cart.subtotal)}</span></div>
          <div className="sum-row"><span>Delivery</span><span>{Number(cart.delivery_fee) ? money(cart.delivery_fee) : 'Free'}</span></div>
          {left > 0 && <p className="small hint">Add {money(left)} more for free delivery.</p>}
          <div className="sum-row total"><span>Total</span><span>{money(cart.total)}</span></div>
          <p className="small muted">Have a coupon? Apply it at checkout.</p>
          <button className="btn btn-primary btn-block" onClick={() => navigate(user ? '/checkout' : '/login?next=/checkout')}>
            {user ? 'Checkout' : 'Log in to checkout'}
          </button>
        </aside>
      </div>
    </div>
  )
}
