import { ChevronLeft, Heart, RotateCcw, ShieldCheck, Truck } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Empty, Field, Qty, Spinner, Stars } from '../components/Common.jsx'
import ProductArt from '../components/ProductArt.jsx'
import ProductCard from '../components/ProductCard.jsx'
import { api } from '../lib/api.js'
import { date, money } from '../lib/format.js'
import { useStore } from '../lib/store.jsx'

export default function ProductPage() {
  const { slug } = useParams()
  const { user, addToCart, toast, wish, toggleWish } = useStore()
  const [product, setProduct] = useState(null)
  const [related, setRelated] = useState([])
  const [reviews, setReviews] = useState(null)
  const [error, setError] = useState('')
  const [qty, setQty] = useState(1)
  const [busy, setBusy] = useState(false)

  const loadReviews = () => api.reviews(slug).then(setReviews).catch(() => setReviews({ results: [], count: 0 }))

  useEffect(() => {
    setProduct(null)
    setError('')
    setQty(1)
    api.product(slug).then(setProduct).catch((e) => setError(e.status === 404 ? 'This product is not available.' : e.message))
    api.related(slug).then(setRelated).catch(() => setRelated([]))
    loadReviews()
    window.scrollTo(0, 0)
  }, [slug]) // eslint-disable-line react-hooks/exhaustive-deps

  if (error) return <div className="container"><Empty title="Product not found" action={<Link className="btn btn-primary" to="/">Back to shop</Link>}>{error}</Empty></div>
  if (!product) return <div className="container"><Spinner /></div>

  const saved = wish.includes(product.slug)
  const add = async () => {
    setBusy(true)
    try {
      await addToCart(product, qty)
      toast(`${qty} × ${product.name} added to cart`)
    } catch (e) {
      toast(e.message, 'bad')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="container">
      <Link to="/" className="back"><ChevronLeft size={16} /> Back to shop</Link>
      <div className="detail">
        <ProductArt product={product} size="lg" />
        <div className="detail-info">
          <div className="small muted">{product.brand} · <Link to={`/?category=${product.category}`}>{product.category_name}</Link></div>
          <h1>{product.name}</h1>
          <Stars value={product.avg_rating} count={product.review_count} size={16} />
          <div className="detail-price">
            <span className="price big">{money(product.price)}</span>
            {product.discount_percent > 0 && <><s className="muted">{money(product.mrp)}</s><span className="deal static">{product.discount_percent}% off</span></>}
          </div>
          <p className="muted">Price includes all taxes.</p>
          <p>{product.description}</p>
          {product.in_stock ? (
            <>
              {product.stock <= 5 && <p className="stock-low">Hurry, only {product.stock} left.</p>}
              <div className="buy-row">
                <Qty value={qty} max={product.stock} onChange={setQty} />
                <button className="btn btn-primary" onClick={add} disabled={busy}>Add to cart</button>
                <button className={`btn btn-ghost ${saved ? 'saved' : ''}`} aria-pressed={saved} onClick={async () => {
                  try { toast((await toggleWish(product.slug)) ? 'Saved to wishlist' : 'Removed from wishlist') } catch (e) { toast(e.message, 'warn') }
                }}>
                  <Heart size={16} /> {saved ? 'Saved' : 'Save'}
                </button>
              </div>
            </>
          ) : (
            <p className="stock-out">Out of stock right now.</p>
          )}
          <ul className="perks">
            <li><Truck size={18} /> Free delivery on orders above ₹999</li>
            <li><ShieldCheck size={18} /> Cash on delivery available</li>
            <li><RotateCcw size={18} /> Cancel any time before it ships</li>
          </ul>
        </div>
      </div>

      <section className="section">
        <h2>Reviews</h2>
        <div className="reviews-layout">
          <div>
            {!reviews && <Spinner />}
            {reviews && reviews.count === 0 && <p className="muted">No reviews yet. Be the first to write one.</p>}
            {reviews?.results.map((r) => (
              <article key={r.id} className="review card">
                <div className="review-head">
                  <Stars value={r.rating} size={13} />
                  {r.verified_purchase && <span className="badge tone-ok">Verified purchase</span>}
                </div>
                {r.title && <h3>{r.title}</h3>}
                {r.body && <p>{r.body}</p>}
                <div className="small muted">{r.author} · {date(r.created_at)}</div>
              </article>
            ))}
          </div>
          {user ? <ReviewForm slug={slug} onDone={() => { loadReviews(); api.product(slug).then(setProduct) }} /> : (
            <div className="card pad"><p className="muted"><Link to="/login">Log in</Link> to write a review.</p></div>
          )}
        </div>
      </section>

      {related.length > 0 && (
        <section className="section">
          <h2>You may also like</h2>
          <div className="grid">{related.map((p) => <ProductCard key={p.slug} product={p} />)}</div>
        </section>
      )}
    </div>
  )
}

function ReviewForm({ slug, onDone }) {
  const { toast } = useStore()
  const [rating, setRating] = useState(5)
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await api.addReview(slug, { rating, title, body })
      toast('Thanks for your review')
      setTitle('')
      setBody('')
      onDone()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="card pad form" onSubmit={submit}>
      <h3>Write a review</h3>
      <fieldset className="rating-pick">
        <legend>Your rating</legend>
        {[1, 2, 3, 4, 5].map((n) => (
          <label key={n} className={n <= rating ? 'on' : ''}>
            <input type="radio" name="stars" value={n} checked={rating === n} onChange={() => setRating(n)} />
            <span aria-hidden="true">★</span><span className="sr-only">{n} stars</span>
          </label>
        ))}
      </fieldset>
      <Field label="Title"><input className="input" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} /></Field>
      <Field label="Your review"><textarea className="input" rows={3} value={body} onChange={(e) => setBody(e.target.value)} /></Field>
      {error && <p className="field-error">{error}</p>}
      <button className="btn btn-primary" disabled={busy}>Post review</button>
    </form>
  )
}
