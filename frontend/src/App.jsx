import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { Spinner, Toasts } from './components/Common.jsx'
import Header from './components/Header.jsx'
import { DEMO } from './lib/api.js'
import { useStore } from './lib/store.jsx'
import AccountPage from './pages/AccountPage.jsx'
import AdminDashboard from './pages/AdminDashboard.jsx'
import { LoginPage, RegisterPage } from './pages/AuthPages.jsx'
import CartPage from './pages/CartPage.jsx'
import CheckoutPage from './pages/CheckoutPage.jsx'
import OrderPage from './pages/OrderPage.jsx'
import OrdersPage from './pages/OrdersPage.jsx'
import PayPage from './pages/PayPage.jsx'
import ProductPage from './pages/ProductPage.jsx'
import Shop from './pages/Shop.jsx'
import WishlistPage from './pages/WishlistPage.jsx'

async function resetDemoData() {
  const { resetDemo } = await import('./demo/demoServer.js')
  resetDemo()
  localStorage.removeItem('shopflow-tokens')
  localStorage.removeItem('shopflow-guest-cart')
  window.location.hash = '#/'
  window.location.reload()
}

function NeedLogin({ children }) {
  const { user, ready } = useStore()
  const location = useLocation()
  if (!ready) return <div className="container"><Spinner /></div>
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(location.pathname)}`} replace />
  return children
}

export default function App() {
  const { toasts } = useStore()
  return (
    <>
      <a href="#main" className="skip">Skip to content</a>
      {DEMO && (
        <div className="demo-bar">
          Preview with sample data. Try the customer or admin account on the login page. Nothing here is real.{' '}
          <button className="link demo-reset" onClick={resetDemoData}>Reset sample data</button>
        </div>
      )}
      <Header />
      <main id="main">
        <Routes>
          <Route path="/" element={<Shop />} />
          <Route path="/product/:slug" element={<ProductPage />} />
          <Route path="/cart" element={<CartPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/wishlist" element={<WishlistPage />} />
          <Route path="/checkout" element={<NeedLogin><CheckoutPage /></NeedLogin>} />
          <Route path="/pay/:number" element={<NeedLogin><PayPage /></NeedLogin>} />
          <Route path="/orders" element={<NeedLogin><OrdersPage /></NeedLogin>} />
          <Route path="/orders/:number" element={<NeedLogin><OrderPage /></NeedLogin>} />
          <Route path="/account" element={<NeedLogin><AccountPage /></NeedLogin>} />
          <Route path="/admin-dashboard" element={<NeedLogin><AdminDashboard /></NeedLogin>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      <footer className="footer">
        <div className="container small muted">ShopFlow · Django REST Framework + React demo store · No real payments</div>
      </footer>
      <Toasts toasts={toasts} />
    </>
  )
}
