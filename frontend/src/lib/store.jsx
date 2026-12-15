// App-wide state: who is logged in, the cart (server cart when logged in, browser cart for guests),
// the wishlist, the theme and small toast messages.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { api, tokens } from './api.js'

const Store = createContext(null)
const GUEST_CART = 'shopflow-guest-cart'
const FREE_DELIVERY = 999
const DELIVERY_FEE = 49

function readGuest() {
  try { return JSON.parse(localStorage.getItem(GUEST_CART)) || [] } catch { return [] }
}

/** Builds the same shape as the server's cart answer from the browser's guest cart. */
export function guestCartView(lines) {
  const items = lines.map((l) => ({ id: l.product.slug, product: l.product, quantity: l.quantity, line_total: (Number(l.product.price) * l.quantity).toFixed(2) }))
  const subtotal = items.reduce((s, i) => s + Number(i.line_total), 0)
  const fee = subtotal === 0 || subtotal >= FREE_DELIVERY ? 0 : DELIVERY_FEE
  return {
    items, item_count: items.reduce((s, i) => s + i.quantity, 0),
    subtotal: subtotal.toFixed(2), delivery_fee: fee.toFixed(2), total: (subtotal + fee).toFixed(2), free_delivery_above: FREE_DELIVERY,
  }
}

export function StoreProvider({ children }) {
  const [user, setUser] = useState(null)
  const [ready, setReady] = useState(false)
  const [cart, setCart] = useState(guestCartView(readGuest()))
  const [wish, setWish] = useState([])
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme || 'dark')
  const [toasts, setToasts] = useState([])
  const toastId = useRef(0)

  const toast = useCallback((text, tone = 'ok') => {
    const id = ++toastId.current
    setToasts((t) => [...t, { id, text, tone }])
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3200)
  }, [])

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    localStorage.setItem('shopflow-theme', theme)
  }, [theme])

  const loadUserData = useCallback(async () => {
    const [c, w] = await Promise.all([api.cart(), api.wishlist()])
    setCart(c)
    setWish(w.map((x) => x.product.slug))
  }, [])

  // On first load, restore the session if tokens are saved.
  useEffect(() => {
    (async () => {
      if (tokens.get()) {
        try {
          setUser(await api.me())
          await loadUserData()
        } catch {
          tokens.set(null)
        }
      }
      setReady(true)
    })()
  }, [loadUserData])

  const afterLogin = useCallback(async (data) => {
    tokens.set({ access: data.access, refresh: data.refresh })
    setUser(data.user)
    const guest = readGuest()
    if (guest.length) {
      const merged = await api.mergeCart(guest.map((l) => ({ product: l.product.slug, quantity: l.quantity })))
      localStorage.removeItem(GUEST_CART)
      if (merged.skipped?.length) toast(`Not added (out of stock): ${merged.skipped.join(', ')}`, 'warn')
    }
    await loadUserData()
    return data.user
  }, [loadUserData, toast])

  const login = useCallback(async (email, password) => afterLogin(await api.login(email, password)), [afterLogin])
  const register = useCallback(async (form) => afterLogin(await api.register(form)), [afterLogin])

  const logout = useCallback(async () => {
    try { await api.logout(tokens.get()?.refresh) } catch { /* token may already be gone */ }
    tokens.set(null)
    setUser(null)
    setWish([])
    setCart(guestCartView(readGuest()))
  }, [])

  const saveGuest = (lines) => {
    localStorage.setItem(GUEST_CART, JSON.stringify(lines))
    setCart(guestCartView(lines))
  }

  const addToCart = useCallback(async (product, quantity = 1) => {
    if (user) {
      setCart(await api.addToCart(product.slug, quantity))
    } else {
      const lines = readGuest()
      const line = lines.find((l) => l.product.slug === product.slug)
      const next = (line?.quantity || 0) + quantity
      if (next > product.stock) throw new Error(product.stock ? `Only ${product.stock} left.` : 'Out of stock.')
      if (next > 10) throw new Error('You can buy at most 10 of one item.')
      if (line) line.quantity = next
      else lines.push({ product, quantity })
      saveGuest(lines)
    }
  }, [user])

  const setQty = useCallback(async (item, quantity) => {
    if (user) return setCart(await api.setQty(item.id, quantity))
    const lines = readGuest()
    const line = lines.find((l) => l.product.slug === item.product.slug)
    if (quantity > item.product.stock) throw new Error(`Only ${item.product.stock} left.`)
    if (line) line.quantity = quantity
    saveGuest(lines)
  }, [user])

  const removeItem = useCallback(async (item) => {
    if (user) return setCart(await api.removeItem(item.id))
    saveGuest(readGuest().filter((l) => l.product.slug !== item.product.slug))
  }, [user])

  const refreshCart = useCallback(async () => { if (user) setCart(await api.cart()) }, [user])

  const toggleWish = useCallback(async (slug) => {
    if (!user) throw new Error('Log in to save items to your wishlist.')
    if (wish.includes(slug)) {
      await api.removeWish(slug)
      setWish((w) => w.filter((s) => s !== slug))
      return false
    }
    await api.addWish(slug)
    setWish((w) => [...w, slug])
    return true
  }, [user, wish])

  const value = useMemo(() => ({
    user, setUser, ready, login, register, logout,
    cart, addToCart, setQty, removeItem, refreshCart,
    wish, toggleWish, theme, toggleTheme: () => setTheme((t) => (t === 'dark' ? 'light' : 'dark')),
    toasts, toast,
  }), [user, ready, login, register, logout, cart, addToCart, setQty, removeItem, refreshCart, wish, toggleWish, theme, toasts, toast])

  return <Store.Provider value={value}>{children}</Store.Provider>
}

export const useStore = () => useContext(Store)
