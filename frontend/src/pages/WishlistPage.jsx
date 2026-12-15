import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Empty, Spinner } from '../components/Common.jsx'
import ProductCard from '../components/ProductCard.jsx'
import { api } from '../lib/api.js'
import { useStore } from '../lib/store.jsx'

export default function WishlistPage() {
  const { user, wish } = useStore()
  const [items, setItems] = useState(null)
  useEffect(() => { if (user) api.wishlist().then(setItems) }, [user, wish.length])

  if (!user) return <div className="container"><Empty title="Your wishlist" action={<Link className="btn btn-primary" to="/login?next=/wishlist">Log in</Link>}>Log in to save products for later.</Empty></div>
  if (!items) return <div className="container"><Spinner /></div>
  const shown = items.filter((i) => wish.includes(i.product.slug))
  if (!shown.length) return <div className="container"><Empty title="Nothing saved yet" action={<Link className="btn btn-primary" to="/">Browse products</Link>}>Tap the heart on any product to save it here.</Empty></div>
  return (
    <div className="container">
      <h1>Wishlist</h1>
      <div className="grid">{shown.map((i) => <ProductCard key={i.id} product={i.product} />)}</div>
    </div>
  )
}
