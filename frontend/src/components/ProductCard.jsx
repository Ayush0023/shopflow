import { Heart } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { money } from '../lib/format.js'
import { useStore } from '../lib/store.jsx'
import { Stars } from './Common.jsx'
import ProductArt from './ProductArt.jsx'

export default function ProductCard({ product }) {
  const { addToCart, toast, wish, toggleWish } = useStore()
  const [busy, setBusy] = useState(false)
  const saved = wish.includes(product.slug)

  const add = async () => {
    setBusy(true)
    try {
      await addToCart(product, 1)
      toast(`${product.name} added to cart`)
    } catch (e) {
      toast(e.message, 'bad')
    } finally {
      setBusy(false)
    }
  }

  const heart = async () => {
    try {
      toast((await toggleWish(product.slug)) ? 'Saved to wishlist' : 'Removed from wishlist')
    } catch (e) {
      toast(e.message, 'warn')
    }
  }

  return (
    <article className="product-card card">
      <button className={`icon-btn heart ${saved ? 'on' : ''}`} aria-label={saved ? 'Remove from wishlist' : 'Save to wishlist'} aria-pressed={saved} onClick={heart}>
        <Heart size={18} />
      </button>
      <Link to={`/product/${product.slug}`} className="product-link">
        <ProductArt product={product} />
        {product.discount_percent > 0 && <span className="deal">{product.discount_percent}% off</span>}
        <div className="small muted">{product.brand} · {product.category_name}</div>
        <h3>{product.name}</h3>
      </Link>
      <Stars value={product.avg_rating} count={product.review_count} />
      <div className="price-row">
        <div>
          <span className="price">{money(product.price)}</span>
          {product.discount_percent > 0 && <s className="small muted">{money(product.mrp)}</s>}
        </div>
        {product.in_stock ? (
          <button className="btn btn-primary btn-sm" onClick={add} disabled={busy}>Add to cart</button>
        ) : (
          <span className="small stock-out">Out of stock</span>
        )}
      </div>
      {product.in_stock && product.stock <= 5 && <div className="small stock-low">Only {product.stock} left</div>}
    </article>
  )
}
