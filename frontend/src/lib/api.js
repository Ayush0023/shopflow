// API client. Adds the JWT, refreshes it once when it expires, and turns errors into readable messages.
// In demo mode (VITE_DEMO=1) every call goes to an in-browser copy of the API instead.
const BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '')
export const DEMO = import.meta.env.VITE_DEMO === '1'
const TOKENS = 'shopflow-tokens'

export class ApiError extends Error {
  constructor(message, status, errors) {
    super(message)
    this.status = status
    this.errors = errors || {}
  }
}

export const tokens = {
  get: () => { try { return JSON.parse(localStorage.getItem(TOKENS)) } catch { return null } },
  set: (t) => (t ? localStorage.setItem(TOKENS, JSON.stringify(t)) : localStorage.removeItem(TOKENS)),
}

let refreshing = null
async function refreshAccess() {
  const current = tokens.get()
  if (!current?.refresh) return false
  refreshing ||= (async () => {
    try {
      const data = await raw('/api/auth/refresh/', { method: 'POST', body: { refresh: current.refresh }, auth: false })
      tokens.set({ access: data.access, refresh: data.refresh || current.refresh })
      return true
    } catch {
      tokens.set(null)
      return false
    } finally {
      setTimeout(() => { refreshing = null }, 0)
    }
  })()
  return refreshing
}

async function raw(path, { method = 'GET', body, auth = true } = {}) {
  if (DEMO) {
    const { demoRequest } = await import('../demo/demoServer.js')
    try {
      return await demoRequest(path, { method, body, token: auth ? tokens.get()?.access : null })
    } catch (e) {
      throw new ApiError(e.message, e.status || 400, e.errors)
    }
  }
  const headers = {}
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  const access = auth ? tokens.get()?.access : null
  if (access) headers.Authorization = `Bearer ${access}`
  let res
  try {
    res = await fetch(`${BASE}${path}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined })
  } catch {
    throw new ApiError('Cannot reach the server. Is Django running on port 8000?', 0)
  }
  if (res.status === 204) return null
  const data = await res.json().catch(() => null)
  if (!res.ok) throw new ApiError(data?.detail || `Request failed (${res.status})`, res.status, data?.errors)
  return data
}

export async function request(path, opts = {}) {
  try {
    return await raw(path, opts)
  } catch (e) {
    if (e.status === 401 && opts.auth !== false && tokens.get()?.refresh && (await refreshAccess())) {
      return raw(path, opts)
    }
    throw e
  }
}

const qs = (params = {}) => {
  const s = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v !== undefined && v !== null && v !== false)).toString()
  return s ? `?${s}` : ''
}

export const api = {
  // auth
  login: (email, password) => request('/api/auth/login/', { method: 'POST', body: { email, password }, auth: false }),
  register: (data) => request('/api/auth/register/', { method: 'POST', body: data, auth: false }),
  logout: (refresh) => request('/api/auth/logout/', { method: 'POST', body: { refresh } }),
  me: () => request('/api/auth/me/'),
  updateMe: (data) => request('/api/auth/me/', { method: 'PATCH', body: data }),
  changePassword: (data) => request('/api/auth/change-password/', { method: 'POST', body: data }),
  addresses: () => request('/api/auth/addresses/'),
  addAddress: (data) => request('/api/auth/addresses/', { method: 'POST', body: data }),
  updateAddress: (id, data) => request(`/api/auth/addresses/${id}/`, { method: 'PATCH', body: data }),
  deleteAddress: (id) => request(`/api/auth/addresses/${id}/`, { method: 'DELETE' }),
  // catalog
  categories: () => request('/api/categories/'),
  products: (params) => request(`/api/products/${qs(params)}`),
  product: (slug) => request(`/api/products/${slug}/`),
  related: (slug) => request(`/api/products/${slug}/related/`),
  reviews: (slug, page = 1) => request(`/api/products/${slug}/reviews/${qs({ page })}`),
  addReview: (slug, data) => request(`/api/products/${slug}/reviews/`, { method: 'POST', body: data }),
  wishlist: () => request('/api/wishlist/'),
  addWish: (slug) => request('/api/wishlist/', { method: 'POST', body: { product: slug } }),
  removeWish: (slug) => request(`/api/wishlist/${slug}/`, { method: 'DELETE' }),
  // cart
  cart: () => request('/api/cart/'),
  addToCart: (slug, quantity = 1) => request('/api/cart/items/', { method: 'POST', body: { product: slug, quantity } }),
  setQty: (id, quantity) => request(`/api/cart/items/${id}/`, { method: 'PATCH', body: { quantity } }),
  removeItem: (id) => request(`/api/cart/items/${id}/`, { method: 'DELETE' }),
  mergeCart: (items) => request('/api/cart/merge/', { method: 'POST', body: { items } }),
  // orders
  coupons: () => request('/api/coupons/'),
  quote: (coupon_code = '') => request('/api/orders/quote/', { method: 'POST', body: { coupon_code } }),
  checkout: (data) => request('/api/orders/checkout/', { method: 'POST', body: data }),
  orders: (params) => request(`/api/orders/${qs(params)}`),
  order: (number) => request(`/api/orders/${number}/`),
  pay: (number) => request(`/api/orders/${number}/pay/`, { method: 'POST' }),
  cancel: (number) => request(`/api/orders/${number}/cancel/`, { method: 'POST' }),
  setStatus: (number, status) => request(`/api/orders/${number}/status/`, { method: 'POST', body: { status } }),
  dashboard: () => request('/api/dashboard/'),
}

/** The invoice needs the login token, so fetch it and open it in a new tab as a page. */
export async function openInvoice(number) {
  const win = window.open('', '_blank')
  let html
  if (DEMO) {
    const { demoInvoice } = await import('../demo/demoServer.js')
    html = demoInvoice(number)
  } else {
    await request('/api/auth/me/') // refreshes the token if needed
    const res = await fetch(`${BASE}/api/orders/${number}/invoice/`, { headers: { Authorization: `Bearer ${tokens.get()?.access}` } })
    html = await res.text()
  }
  if (win) {
    win.document.open()
    win.document.write(html)
    win.document.close()
    return
  }
  showInvoiceOverlay(html)
}

/** When pop-ups are blocked (for example inside the preview frame), show the invoice over the page instead. */
function showInvoiceOverlay(html) {
  const wrap = document.createElement('div')
  wrap.className = 'invoice-overlay'
  wrap.setAttribute('role', 'dialog')
  wrap.setAttribute('aria-label', 'Invoice')
  const close = document.createElement('button')
  close.className = 'btn btn-primary btn-sm'
  close.textContent = 'Close invoice'
  close.onclick = () => wrap.remove()
  const frame = document.createElement('iframe')
  frame.title = 'Invoice'
  frame.srcdoc = html
  wrap.append(close, frame)
  document.body.append(wrap)
  close.focus()
}
