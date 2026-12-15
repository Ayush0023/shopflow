import { SlidersHorizontal, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Empty, Spinner } from '../components/Common.jsx'
import ProductCard from '../components/ProductCard.jsx'
import { CategoryIcon } from '../components/ProductArt.jsx'
import { api } from '../lib/api.js'

const SORTS = [
  ['-created_at', 'Newest'],
  ['price', 'Price: low to high'],
  ['-price', 'Price: high to low'],
  ['-avg_rating', 'Top rated'],
  ['name', 'Name A–Z'],
]

export default function Shop() {
  const [params, setParams] = useSearchParams()
  const [categories, setCategories] = useState([])
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [showFilters, setShowFilters] = useState(false)
  const get = (k) => params.get(k) || ''

  useEffect(() => { api.categories().then(setCategories).catch(() => {}) }, [])

  useEffect(() => {
    setData(null)
    setError('')
    const query = Object.fromEntries(params.entries())
    api.products(query).then(setData).catch((e) => setError(e.message))
  }, [params])

  const update = (changes) => {
    const next = new URLSearchParams(params)
    Object.entries(changes).forEach(([k, v]) => (v === '' || v == null ? next.delete(k) : next.set(k, v)))
    if (!('page' in changes)) next.delete('page')
    setParams(next)
  }

  const page = Number(get('page') || 1)
  const pages = data ? Math.max(1, Math.ceil(data.count / 12)) : 1
  const filtered = ['search', 'category', 'min_price', 'max_price', 'min_rating', 'in_stock'].some((k) => get(k))

  return (
    <div className="container">
      {!filtered && page === 1 && (
        <section className="hero">
          <p className="eyebrow">Free delivery above ₹999 · Cash on delivery</p>
          <h1>Everyday gear, delivered fast.</h1>
          <p className="muted">Browse audio, wearables, bags, books and more. Use code <b>WELCOME10</b> for 10% off your first order.</p>
        </section>
      )}

      <div className="chips" role="list" aria-label="Categories">
        <button role="listitem" className={`chip ${!get('category') ? 'on' : ''}`} onClick={() => update({ category: '' })}>All</button>
        {categories.map((c) => (
          <button role="listitem" key={c.slug} className={`chip ${get('category') === c.slug ? 'on' : ''}`} onClick={() => update({ category: c.slug })}>
            <CategoryIcon icon={c.icon} size={15} /> {c.name}
          </button>
        ))}
      </div>

      <div className="toolbar">
        <div className="muted">
          {data ? `${data.count} product${data.count === 1 ? '' : 's'}` : 'Loading…'}
          {get('search') && <> for “{get('search')}” <button className="link" onClick={() => update({ search: '' })}>clear</button></>}
        </div>
        <div className="toolbar-right">
          <button className="btn btn-ghost btn-sm filters-toggle" onClick={() => setShowFilters((s) => !s)} aria-expanded={showFilters}>
            <SlidersHorizontal size={16} /> Filters
          </button>
          <label className="sr-only" htmlFor="sort">Sort by</label>
          <select id="sort" className="select" value={get('ordering') || '-created_at'} onChange={(e) => update({ ordering: e.target.value === '-created_at' ? '' : e.target.value })}>
            {SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </div>
      </div>

      <div className="shop-layout">
        <aside className={`filters card ${showFilters ? 'open' : ''}`} aria-label="Filters">
          <div className="filters-head">
            <h2>Filters</h2>
            {filtered && <button className="link" onClick={() => setParams(new URLSearchParams())}><X size={14} /> Reset</button>}
          </div>
          <PriceFilter key={`${get('min_price')}-${get('max_price')}`} min={get('min_price')} max={get('max_price')} onApply={(min_price, max_price) => update({ min_price, max_price })} />
          <fieldset>
            <legend>Rating</legend>
            {[4, 3].map((r) => (
              <label key={r} className="check">
                <input type="radio" name="rating" checked={get('min_rating') === String(r)} onChange={() => update({ min_rating: r })} /> {r}★ and up
              </label>
            ))}
            <label className="check"><input type="radio" name="rating" checked={!get('min_rating')} onChange={() => update({ min_rating: '' })} /> Any</label>
          </fieldset>
          <label className="check">
            <input type="checkbox" checked={get('in_stock') === 'true'} onChange={(e) => update({ in_stock: e.target.checked ? 'true' : '' })} /> In stock only
          </label>
        </aside>

        <section aria-live="polite">
          {error && <Empty title="Couldn't load products">{error}</Empty>}
          {!data && !error && <Spinner />}
          {data && data.results.length === 0 && (
            <Empty title="Nothing matches" action={<button className="btn btn-primary" onClick={() => setParams(new URLSearchParams())}>Clear filters</button>}>
              Try another word or remove a filter.
            </Empty>
          )}
          {data && data.results.length > 0 && (
            <>
              <div className="grid">{data.results.map((p) => <ProductCard key={p.slug} product={p} />)}</div>
              {pages > 1 && (
                <nav className="pager" aria-label="Pages">
                  <button className="btn btn-ghost btn-sm" disabled={page <= 1} onClick={() => update({ page: page - 1 })}>Previous</button>
                  <span className="muted">Page {page} of {pages}</span>
                  <button className="btn btn-ghost btn-sm" disabled={page >= pages} onClick={() => update({ page: page + 1 })}>Next</button>
                </nav>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  )
}

function PriceFilter({ min, max, onApply }) {
  const [lo, setLo] = useState(min)
  const [hi, setHi] = useState(max)
  return (
    <form className="price-filter" onSubmit={(e) => { e.preventDefault(); onApply(lo, hi) }}>
      <fieldset>
        <legend>Price (₹)</legend>
        <div className="row-2">
          <label><span className="sr-only">Minimum price</span><input className="input" inputMode="numeric" placeholder="Min" value={lo} onChange={(e) => setLo(e.target.value.replace(/\D/g, ''))} /></label>
          <label><span className="sr-only">Maximum price</span><input className="input" inputMode="numeric" placeholder="Max" value={hi} onChange={(e) => setHi(e.target.value.replace(/\D/g, ''))} /></label>
        </div>
        <button className="btn btn-ghost btn-sm" type="submit">Apply</button>
      </fieldset>
    </form>
  )
}
