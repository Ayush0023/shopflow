import { Heart, LayoutDashboard, LogOut, Moon, Package, Search, ShoppingCart, Sun, User } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, NavLink, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { useStore } from '../lib/store.jsx'

export default function Header() {
  const { user, cart, theme, toggleTheme, logout } = useStore()
  const [params] = useSearchParams()
  const [q, setQ] = useState(params.get('search') || '')
  const [menu, setMenu] = useState(false)
  const navigate = useNavigate()
  const location = useLocation()

  useEffect(() => setMenu(false), [location.pathname])
  useEffect(() => { if (location.pathname === '/') setQ(params.get('search') || '') }, [params, location.pathname])

  const submit = (e) => {
    e.preventDefault()
    const next = new URLSearchParams()
    if (q.trim()) next.set('search', q.trim())
    navigate(`/?${next.toString()}`)
  }

  return (
    <header className="header">
      <div className="container header-row">
        <Link to="/" className="logo" aria-label="ShopFlow home">Shop<span>Flow</span></Link>
        <form className="search" role="search" onSubmit={submit}>
          <Search size={18} aria-hidden="true" />
          <label className="sr-only" htmlFor="site-search">Search products</label>
          <input id="site-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search products, brands…" />
        </form>
        <nav className="header-actions" aria-label="Main">
          <button className="icon-btn" onClick={toggleTheme} aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}>
            {theme === 'dark' ? <Sun size={19} /> : <Moon size={19} />}
          </button>
          <NavLink to="/wishlist" className="icon-btn" aria-label="Wishlist"><Heart size={19} /></NavLink>
          <NavLink to="/cart" className="icon-btn cart-btn" aria-label={`Cart, ${cart.item_count} items`}>
            <ShoppingCart size={19} />
            {cart.item_count > 0 && <span className="count">{cart.item_count}</span>}
          </NavLink>
          {user ? (
            <div className="menu-wrap">
              <button className="btn btn-ghost btn-sm" aria-expanded={menu} aria-haspopup="menu" onClick={() => setMenu((m) => !m)}>
                <User size={16} /> {user.first_name || 'Account'}
              </button>
              {menu && (
                <div className="menu card" role="menu">
                  <Link role="menuitem" to="/orders"><Package size={16} /> My orders</Link>
                  <Link role="menuitem" to="/account"><User size={16} /> Account</Link>
                  {user.is_staff && <Link role="menuitem" to="/admin-dashboard"><LayoutDashboard size={16} /> Shop dashboard</Link>}
                  <button role="menuitem" onClick={logout}><LogOut size={16} /> Log out</button>
                </div>
              )}
            </div>
          ) : (
            <Link to="/login" className="btn btn-primary btn-sm">Log in</Link>
          )}
        </nav>
      </div>
    </header>
  )
}
