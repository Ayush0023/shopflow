// In-browser copy of the ShopFlow API, used only by the preview build (VITE_DEMO=1).
// It starts from data exported from the real Django backend (scripts/export_demo_data.py)
// and follows the same rules: stock checks, coupons, delivery fee, order statuses, refunds.
// Changes are kept in this browser's localStorage, so a reload keeps your cart and orders.
import seed from './demo-data.json'

const STORE_KEY = 'shopflow-demo-db-v1'
const PAGE_SIZE = 12
const S = seed.settings
const STATUS_LABEL = {
  pending: 'Waiting for payment', confirmed: 'Confirmed', packed: 'Packed', shipped: 'Shipped', delivered: 'Delivered', cancelled: 'Cancelled',
}
const PAYMENT_LABEL = { cod: 'Cash on delivery', demo_online: 'Online (demo, no real money)' }
const TRANSITIONS = {
  pending: ['confirmed', 'cancelled'], confirmed: ['packed', 'cancelled'], packed: ['shipped', 'cancelled'],
  shipped: ['delivered'], delivered: [], cancelled: [],
}
const CUSTOMER_CANCELLABLE = ['pending', 'confirmed', 'packed']
const LIST_FIELDS = ['id', 'name', 'slug', 'brand', 'price', 'mrp', 'discount_percent', 'stock', 'in_stock', 'category', 'category_name',
  'category_icon', 'image', 'is_featured', 'avg_rating', 'review_count']

class DemoError extends Error {
  constructor(status, message, errors) {
    super(message)
    this.status = status
    this.errors = errors
  }
}
const fail = (status, message, field) => { throw new DemoError(status, message, field ? { [field]: [message] } : undefined) }
const money = (n) => (Math.round(n * 100) / 100).toFixed(2)
const num = (s) => Number(s)
const now = () => new Date().toISOString()
const hex = (n) => Array.from({ length: n }, () => Math.floor(Math.random() * 16).toString(16)).join('').toUpperCase()

// ---------- state ----------
function freshState() {
  const users = seed.users.map((u) => ({
    ...u.user, password: u.password, addresses: u.addresses, wishlist: u.wishlist.map((slug) => ({ slug, created_at: now() })), cart: [],
  }))
  const orders = [...seed.users.flatMap((u) => u.orders.map((o) => ({ ...o, user_id: u.user.id }))), ...seed.other_orders.map((o) => ({ ...o, user_id: 0 }))]
  return {
    products: seed.products.map((p) => ({ ...p, reviews: p.reviews.map((r) => ({ ...r })) })),
    coupons: seed.coupons.map((c) => ({ ...c })),
    users,
    orders,
    nextId: 1000,
  }
}

let db = null
function load() {
  if (db) return db
  try { db = JSON.parse(localStorage.getItem(STORE_KEY)) } catch { db = null }
  if (!db || !Array.isArray(db.products)) db = freshState()
  return db
}
function save() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(db)) } catch { /* private mode: keep it in memory */ }
}
export function resetDemo() {
  db = freshState()
  save()
}
const newId = () => ++load().nextId

// ---------- helpers ----------
const listProduct = (p) => Object.fromEntries(LIST_FIELDS.map((k) => [k, p[k]]))
const detailProduct = (p) => ({ ...listProduct(p), description: p.description, created_at: p.created_at })
const findProduct = (slug) => load().products.find((p) => p.slug === slug)
function syncProduct(p) {
  p.in_stock = p.stock > 0
  p.review_count = p.reviews.length
  p.avg_rating = p.reviews.length ? Math.round((p.reviews.reduce((s, r) => s + r.rating, 0) / p.reviews.length) * 10) / 10 : null
}
function paginate(rows, query, path) {
  const page = Math.max(1, parseInt(query.get('page') || '1', 10) || 1)
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE))
  if (page > pages && rows.length) fail(404, 'Invalid page.')
  const link = (n) => { const q = new URLSearchParams(query); q.set('page', n); return `${path}?${q}` }
  return {
    count: rows.length,
    next: page < pages ? link(page + 1) : null,
    previous: page > 1 ? link(page - 1) : null,
    results: rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
  }
}
function userFromToken(token) {
  const m = /^demo-access-(\d+)$/.exec(token || '')
  return m ? load().users.find((u) => u.id === Number(m[1])) : null
}
const publicUser = (u) => ({ id: u.id, email: u.email, first_name: u.first_name, last_name: u.last_name, phone: u.phone, is_staff: u.is_staff, date_joined: u.date_joined })
const tokensFor = (u) => ({ access: `demo-access-${u.id}`, refresh: `demo-refresh-${u.id}` })

function cartView(user) {
  const items = user.cart
    .map((line) => ({ line, product: findProduct(line.slug) }))
    .filter((x) => x.product)
    .map(({ line, product }) => ({ id: line.id, product: listProduct(product), quantity: line.quantity, line_total: money(num(product.price) * line.quantity) }))
  const subtotal = items.reduce((s, i) => s + num(i.line_total), 0)
  const fee = deliveryFee(subtotal)
  return {
    items, item_count: items.reduce((s, i) => s + i.quantity, 0), subtotal: money(subtotal), delivery_fee: money(fee),
    total: money(subtotal + fee), free_delivery_above: S.free_delivery_above, updated_at: now(),
  }
}
const deliveryFee = (subtotal) => (subtotal === 0 || subtotal >= S.free_delivery_above ? 0 : S.delivery_fee)
function checkQuantity(product, quantity) {
  if (quantity > S.max_qty) fail(400, `You can buy at most ${S.max_qty} of one item.`, 'quantity')
  if (quantity > product.stock) fail(400, `${product.name} ${product.stock === 0 ? 'is out of stock' : `has only ${product.stock} left`}.`, 'quantity')
}
function cartSubtotal(user) {
  return user.cart.reduce((s, l) => s + num(findProduct(l.slug)?.price || 0) * l.quantity, 0)
}
function findCoupon(code, user, subtotal) {
  const coupon = load().coupons.find((c) => c.code === code.trim().toUpperCase())
  if (!coupon) fail(400, 'Coupon code not found.', 'coupon')
  if (subtotal < num(coupon.min_order)) fail(400, `Add items worth ₹${Math.ceil(num(coupon.min_order) - subtotal)} more to use this coupon.`, 'coupon')
  if (coupon.one_per_user && load().orders.some((o) => o.user_id === user.id && o.coupon_code === coupon.code && o.status !== 'cancelled')) {
    fail(400, 'You have already used this coupon.', 'coupon')
  }
  return coupon
}
function discountFor(coupon, subtotal) {
  let amount = coupon.kind === 'percent' ? (subtotal * num(coupon.value)) / 100 : num(coupon.value)
  if (coupon.max_discount !== null) amount = Math.min(amount, num(coupon.max_discount))
  return Math.min(amount, subtotal)
}
function quote(user, code = '') {
  const subtotal = cartSubtotal(user)
  const discount = code ? discountFor(findCoupon(code, user, subtotal), subtotal) : 0
  const fee = deliveryFee(subtotal)
  return { subtotal: money(subtotal), discount: money(discount), delivery_fee: money(fee), total: money(subtotal - discount + fee), coupon: code ? code.trim().toUpperCase() : '' }
}
function orderDetail(o) {
  const { user_id, ...rest } = o // eslint-disable-line no-unused-vars
  return { ...rest, can_cancel: CUSTOMER_CANCELLABLE.includes(o.status) }
}
function orderListRow(o) {
  return {
    number: o.number, status: o.status, status_label: o.status_label, payment_method: o.payment_method, payment_status: o.payment_status,
    total: o.total, item_count: o.items.reduce((s, i) => s + i.quantity, 0), first_item: [...o.items.map((i) => i.product_name)].sort()[0] || '', created_at: o.created_at,
  }
}
function addEvent(o, status, note) {
  o.events.push({ status, label: STATUS_LABEL[status], note, created_at: now() })
  o.updated_at = now()
}
function changeStatus(o, status, { byCustomer = false } = {}) {
  if (!STATUS_LABEL[status]) fail(400, 'Unknown status.', 'status')
  if (byCustomer && (status !== 'cancelled' || !CUSTOMER_CANCELLABLE.includes(o.status))) fail(400, "This order can't be cancelled any more.")
  if (!TRANSITIONS[o.status].includes(status)) fail(400, `Can't move an order from ${STATUS_LABEL[o.status]} to ${STATUS_LABEL[status]}.`, 'status')
  let note = ''
  if (status === 'cancelled') {
    o.items.forEach((i) => { const p = findProduct(i.product_slug); if (p) { p.stock += i.quantity; syncProduct(p) } })
    if (o.payment_status === 'paid') { o.payment_status = 'refunded'; note = 'Cancelled. Demo payment refunded.' }
  }
  if (status === 'delivered' && o.payment_method === 'cod') {
    o.payment_status = 'paid'
    o.payment_reference = o.payment_reference || 'COD-COLLECTED'
  }
  o.status = status
  o.status_label = STATUS_LABEL[status]
  addEvent(o, status, note || (byCustomer ? 'Cancelled by you.' : STATUS_LABEL[status]))
}
function visibleOrder(user, number) {
  const o = load().orders.find((x) => x.number === number)
  if (!o || (o.user_id !== user.id && !user.is_staff)) fail(404, 'Not found.')
  return o
}

// ---------- routes ----------
const routes = []
const on = (method, pattern, handler, { auth = false, staff = false } = {}) => routes.push({ method, pattern, handler, auth, staff })

on('GET', /^\/api\/health\/$/, () => ({ status: 'ok', database: 'browser demo', cache: 'none', background_jobs: 'none' }))

// auth
on('POST', /^\/api\/auth\/login\/$/, ({ body }) => {
  const u = load().users.find((x) => x.email.toLowerCase() === String(body?.email || '').trim().toLowerCase())
  if (!u || u.password !== body?.password) fail(401, 'No active account found with the given credentials')
  return { ...tokensFor(u), user: publicUser(u) }
})
on('POST', /^\/api\/auth\/register\/$/, ({ body = {} }) => {
  const email = String(body.email || '').trim().toLowerCase()
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) fail(400, 'Enter a valid email address.', 'email')
  if (load().users.some((u) => u.email === email)) fail(400, 'An account with this email already exists.', 'email')
  if (String(body.password || '').length < 8) fail(400, 'Ensure this field has at least 8 characters.', 'password')
  if (/^\d+$/.test(body.password)) fail(400, 'This password is entirely numeric.', 'password')
  if (body.phone && !/^[6-9]\d{9}$/.test(body.phone)) fail(400, 'Enter a 10 digit Indian mobile number.', 'phone')
  const u = { id: newId(), email, first_name: body.first_name || '', last_name: body.last_name || '', phone: body.phone || '', is_staff: false,
    date_joined: now(), password: body.password, addresses: [], wishlist: [], cart: [] }
  load().users.push(u)
  return { status: 201, data: { user: publicUser(u), ...tokensFor(u) } }
})
on('POST', /^\/api\/auth\/refresh\/$/, ({ body }) => {
  const m = /^demo-refresh-(\d+)$/.exec(body?.refresh || '')
  if (!m) fail(401, 'Token is invalid or expired')
  return { access: `demo-access-${m[1]}`, refresh: body.refresh }
})
on('POST', /^\/api\/auth\/logout\/$/, () => null, { auth: true })
on('GET', /^\/api\/auth\/me\/$/, ({ user }) => publicUser(user), { auth: true })
on('PATCH', /^\/api\/auth\/me\/$/, ({ user, body = {} }) => {
  if (body.phone && !/^[6-9]\d{9}$/.test(body.phone)) fail(400, 'Enter a 10 digit Indian mobile number.', 'phone')
  for (const k of ['first_name', 'last_name', 'phone']) if (k in body) user[k] = body[k]
  return publicUser(user)
}, { auth: true })
on('POST', /^\/api\/auth\/change-password\/$/, ({ user, body = {} }) => {
  if (body.old_password !== user.password) fail(400, 'Current password is wrong.', 'old_password')
  if (String(body.new_password || '').length < 8) fail(400, 'Ensure this field has at least 8 characters.', 'new_password')
  user.password = body.new_password
  return { detail: 'Password changed.' }
}, { auth: true })

// addresses
function checkAddress(a) {
  for (const k of ['full_name', 'phone', 'line1', 'city', 'state', 'pincode']) if (!String(a[k] || '').trim()) fail(400, 'This field may not be blank.', k)
  if (!/^[6-9]\d{9}$/.test(a.phone)) fail(400, 'Enter a 10 digit Indian mobile number.', 'phone')
  if (!/^[1-9]\d{5}$/.test(a.pincode)) fail(400, 'Enter a valid 6 digit PIN code.', 'pincode')
}
const sortedAddresses = (user) => [...user.addresses].sort((a, b) => (b.is_default - a.is_default) || b.created_at.localeCompare(a.created_at))
function setDefault(user, address) {
  if (address.is_default) user.addresses.forEach((a) => { if (a !== address) a.is_default = false })
}
on('GET', /^\/api\/auth\/addresses\/$/, ({ user }) => sortedAddresses(user), { auth: true })
on('POST', /^\/api\/auth\/addresses\/$/, ({ user, body = {} }) => {
  const a = { line2: '', ...body, id: newId(), is_default: Boolean(body.is_default) || user.addresses.length === 0, created_at: now() }
  checkAddress(a)
  user.addresses.push(a)
  setDefault(user, a)
  return { status: 201, data: a }
}, { auth: true })
on('PATCH', /^\/api\/auth\/addresses\/(\d+)\/$/, ({ user, body = {}, match }) => {
  const a = user.addresses.find((x) => x.id === Number(match[1]))
  if (!a) fail(404, 'Not found.')
  const next = { ...a, ...body, id: a.id }
  checkAddress(next)
  Object.assign(a, next)
  setDefault(user, a)
  return a
}, { auth: true })
on('DELETE', /^\/api\/auth\/addresses\/(\d+)\/$/, ({ user, match }) => {
  const i = user.addresses.findIndex((x) => x.id === Number(match[1]))
  if (i < 0) fail(404, 'Not found.')
  user.addresses.splice(i, 1)
  return null
}, { auth: true })

// catalog
on('GET', /^\/api\/categories\/$/, () => seed.categories.map((c) => ({ ...c, product_count: load().products.filter((p) => p.category === c.slug).length })))
on('GET', /^\/api\/products\/$/, ({ query }) => {
  let rows = load().products
  const q = (query.get('search') || '').trim().toLowerCase()
  if (q) rows = rows.filter((p) => q.split(/\s+/).every((w) => [p.name, p.brand, p.description, p.category_name].join(' ').toLowerCase().includes(w)))
  if (query.get('category')) rows = rows.filter((p) => p.category === query.get('category'))
  if (query.get('brand')) rows = rows.filter((p) => p.brand.toLowerCase() === query.get('brand').toLowerCase())
  if (query.get('min_price')) rows = rows.filter((p) => num(p.price) >= num(query.get('min_price')))
  if (query.get('max_price')) rows = rows.filter((p) => num(p.price) <= num(query.get('max_price')))
  if (query.get('in_stock') === 'true') rows = rows.filter((p) => p.stock > 0)
  if (query.get('featured') === 'true') rows = rows.filter((p) => p.is_featured)
  if (query.get('min_rating')) rows = rows.filter((p) => (p.avg_rating || 0) >= num(query.get('min_rating')))
  const ordering = query.get('ordering') || '-created_at'
  const desc = ordering.startsWith('-')
  const key = ordering.replace(/^-/, '')
  const val = (p) => (key === 'price' ? num(p.price) : key === 'avg_rating' ? (p.avg_rating ?? -1) : p[key])
  rows = [...rows].sort((a, b) => { const x = val(a); const y = val(b); return (x < y ? -1 : x > y ? 1 : 0) * (desc ? -1 : 1) })
  return paginate(rows.map(listProduct), query, '/api/products/')
})
on('GET', /^\/api\/products\/([\w-]+)\/$/, ({ match }) => {
  const p = findProduct(match[1])
  if (!p) fail(404, 'Not found.')
  return detailProduct(p)
})
on('GET', /^\/api\/products\/([\w-]+)\/related\/$/, ({ match }) => {
  const p = findProduct(match[1])
  if (!p) fail(404, 'Not found.')
  return load().products.filter((x) => x.category === p.category && x.slug !== p.slug).slice(0, 4).map(listProduct)
})
on('GET', /^\/api\/products\/([\w-]+)\/reviews\/$/, ({ match, query }) => {
  const p = findProduct(match[1])
  if (!p) fail(404, 'Not found.')
  return paginate([...p.reviews].sort((a, b) => b.created_at.localeCompare(a.created_at)), query, `/api/products/${p.slug}/reviews/`)
})
on('POST', /^\/api\/products\/([\w-]+)\/reviews\/$/, ({ match, user, body = {} }) => {
  const p = findProduct(match[1])
  if (!p) fail(404, 'Not found.')
  if (p.reviews.some((r) => r.user_id === user.id)) fail(400, 'You have already reviewed this product.')
  const rating = Number(body.rating)
  if (!(rating >= 1 && rating <= 5)) fail(400, 'Ensure this value is between 1 and 5.', 'rating')
  const bought = load().orders.some((o) => o.user_id === user.id && o.status === 'delivered' && o.items.some((i) => i.product_slug === p.slug))
  const review = { id: newId(), user_id: user.id, rating, title: body.title || '', body: body.body || '', verified_purchase: bought, created_at: now(),
    author: `${user.first_name} ${(user.last_name || '').slice(0, 1)}`.trim() || user.email.split('@')[0] }
  p.reviews.push(review)
  syncProduct(p)
  return { status: 201, data: review }
}, { auth: true })

// wishlist
on('GET', /^\/api\/wishlist\/$/, ({ user }) => user.wishlist
  .map((w, i) => ({ w, i, p: findProduct(w.slug) })).filter((x) => x.p).reverse()
  .map(({ w, i, p }) => ({ id: i + 1, product: listProduct(p), created_at: w.created_at })), { auth: true })
on('POST', /^\/api\/wishlist\/$/, ({ user, body = {} }) => {
  const p = findProduct(body.product)
  if (!p) fail(400, 'Object with slug does not exist.', 'product')
  if (!user.wishlist.some((w) => w.slug === p.slug)) user.wishlist.push({ slug: p.slug, created_at: now() })
  return { status: 201, data: { product: listProduct(p) } }
}, { auth: true })
on('DELETE', /^\/api\/wishlist\/([\w-]+)\/$/, ({ user, match }) => {
  user.wishlist = user.wishlist.filter((w) => w.slug !== match[1])
  return null
}, { auth: true })

// cart
on('GET', /^\/api\/cart\/$/, ({ user }) => cartView(user), { auth: true })
on('DELETE', /^\/api\/cart\/$/, ({ user }) => { user.cart = []; return null }, { auth: true })
on('POST', /^\/api\/cart\/items\/$/, ({ user, body = {} }) => {
  const p = findProduct(body.product)
  if (!p) fail(400, 'Object with slug does not exist.', 'product')
  const quantity = Math.max(1, parseInt(body.quantity || 1, 10))
  const line = user.cart.find((l) => l.slug === p.slug)
  checkQuantity(p, (line?.quantity || 0) + quantity)
  if (line) line.quantity += quantity
  else user.cart.push({ id: newId(), slug: p.slug, quantity })
  return { status: 201, data: cartView(user) }
}, { auth: true })
on('PATCH', /^\/api\/cart\/items\/(\d+)\/$/, ({ user, match, body = {} }) => {
  const line = user.cart.find((l) => l.id === Number(match[1]))
  if (!line) fail(404, 'Not found.')
  const quantity = parseInt(body.quantity, 10)
  if (!(quantity >= 1)) fail(400, 'Ensure this value is greater than or equal to 1.', 'quantity')
  checkQuantity(findProduct(line.slug), quantity)
  line.quantity = quantity
  return cartView(user)
}, { auth: true })
on('DELETE', /^\/api\/cart\/items\/(\d+)\/$/, ({ user, match }) => {
  user.cart = user.cart.filter((l) => l.id !== Number(match[1]))
  return cartView(user)
}, { auth: true })
on('POST', /^\/api\/cart\/merge\/$/, ({ user, body = {} }) => {
  const skipped = []
  for (const item of body.items || []) {
    const p = findProduct(item.product)
    if (!p || p.stock === 0) { skipped.push(p ? p.name : item.product); continue }
    let line = user.cart.find((l) => l.slug === p.slug)
    if (!line) { line = { id: newId(), slug: p.slug, quantity: 0 }; user.cart.push(line) }
    line.quantity = Math.min(line.quantity + Number(item.quantity || 1), p.stock, S.max_qty)
  }
  return { ...cartView(user), skipped }
}, { auth: true })

// orders
on('GET', /^\/api\/coupons\/$/, () => load().coupons.map(({ one_per_user, ...c }) => c)) // eslint-disable-line no-unused-vars
on('POST', /^\/api\/orders\/quote\/$/, ({ user, body = {} }) => quote(user, body.coupon_code || ''), { auth: true })
on('POST', /^\/api\/orders\/checkout\/$/, ({ user, body = {} }) => {
  const address = user.addresses.find((a) => a.id === Number(body.address_id))
  if (!address) fail(400, 'Pick one of your saved addresses.', 'address')
  if (!PAYMENT_LABEL[body.payment_method]) fail(400, 'Choose cash on delivery or demo online payment.', 'payment_method')
  if (!user.cart.length) fail(400, 'Your cart is empty.', 'cart')
  const lines = user.cart.map((l) => ({ l, p: findProduct(l.slug) }))
  const problems = lines.filter(({ l, p }) => !p || p.stock < l.quantity).map(({ p }) => (p.stock ? `${p.name}: only ${p.stock} left.` : `${p.name} is out of stock.`))
  if (problems.length) fail(400, problems.join(' '), 'cart')
  const totals = quote(user, body.coupon_code || '')
  const cod = body.payment_method === 'cod'
  const status = cod ? 'confirmed' : 'pending'
  const stamp = new Date().toISOString().slice(2, 10).replace(/-/g, '')
  const order = {
    number: `SF${stamp}${hex(6)}`, user_id: user.id, status, status_label: STATUS_LABEL[status],
    payment_method: body.payment_method, payment_method_label: PAYMENT_LABEL[body.payment_method], payment_status: 'pending', payment_reference: '',
    ship_name: address.full_name, ship_phone: address.phone,
    ship_address: [address.line1, address.line2, `${address.city}, ${address.state}`].filter(Boolean).join('\n'),
    ship_city: address.city, ship_pincode: address.pincode,
    subtotal: totals.subtotal, discount: totals.discount, delivery_fee: totals.delivery_fee, total: totals.total, coupon_code: totals.coupon,
    note: String(body.note || '').slice(0, 255),
    items: lines.map(({ l, p }) => ({ id: newId(), product_name: p.name, product_slug: p.slug, unit_price: p.price, quantity: l.quantity, line_total: money(num(p.price) * l.quantity) })),
    events: [], customer: user.email, created_at: now(), updated_at: now(),
  }
  lines.forEach(({ l, p }) => { p.stock -= l.quantity; syncProduct(p) })
  addEvent(order, status, cod ? 'Order placed. Pay cash when it arrives.' : 'Order placed. Waiting for payment.')
  load().orders.unshift(order)
  user.cart = []
  return { status: 201, data: orderDetail(order) }
}, { auth: true })
on('GET', /^\/api\/orders\/$/, ({ user, query }) => {
  let rows = load().orders
  if (!(user.is_staff && query.get('all'))) rows = rows.filter((o) => o.user_id === user.id)
  if (query.get('status')) rows = rows.filter((o) => o.status === query.get('status'))
  if (query.get('payment_method')) rows = rows.filter((o) => o.payment_method === query.get('payment_method'))
  rows = [...rows].sort((a, b) => b.created_at.localeCompare(a.created_at))
  return paginate(rows.map(orderListRow), query, '/api/orders/')
}, { auth: true })
on('GET', /^\/api\/orders\/(\w+)\/$/, ({ user, match }) => orderDetail(visibleOrder(user, match[1])), { auth: true })
on('POST', /^\/api\/orders\/(\w+)\/pay\/$/, ({ user, match }) => {
  const o = visibleOrder(user, match[1])
  if (o.user_id !== user.id) fail(403, 'Only the buyer can pay for this order.')
  if (o.payment_method !== 'demo_online') fail(400, 'This order is cash on delivery.')
  if (o.payment_status === 'paid') fail(400, 'This order is already paid.')
  if (o.status !== 'pending') fail(400, "This order can't be paid now.")
  o.payment_status = 'paid'
  o.payment_reference = `DEMO-${hex(8)}`
  o.status = 'confirmed'
  o.status_label = STATUS_LABEL.confirmed
  addEvent(o, 'confirmed', `Demo payment received (${o.payment_reference}).`)
  return orderDetail(o)
}, { auth: true })
on('POST', /^\/api\/orders\/(\w+)\/cancel\/$/, ({ user, match }) => {
  const o = visibleOrder(user, match[1])
  if (o.user_id !== user.id) fail(403, 'Only the buyer can cancel this order.')
  changeStatus(o, 'cancelled', { byCustomer: true })
  return orderDetail(o)
}, { auth: true })
on('POST', /^\/api\/orders\/(\w+)\/status\/$/, ({ user, match, body = {} }) => {
  const o = visibleOrder(user, match[1])
  changeStatus(o, body.status)
  return orderDetail(o)
}, { auth: true, staff: true })
on('GET', /^\/api\/dashboard\/$/, () => {
  const all = load().orders
  const live = all.filter((o) => o.status !== 'cancelled')
  const revenue = live.reduce((s, o) => s + num(o.total), 0)
  const days = [...Array(7)].map((_, i) => { const d = new Date(); d.setDate(d.getDate() - 6 + i); return d.toLocaleDateString('en-CA') })
  const units = {}
  live.forEach((o) => o.items.forEach((i) => { units[i.product_name] = (units[i.product_name] || 0) + i.quantity }))
  return {
    revenue: money(revenue),
    orders: live.length,
    customers: new Set(live.map((o) => o.user_id)).size,
    avg_order_value: money(live.length ? revenue / live.length : 0),
    status_counts: Object.fromEntries(Object.keys(STATUS_LABEL).map((s) => [s, all.filter((o) => o.status === s).length])),
    last_7_days: days.map((day) => {
      const rows = live.filter((o) => new Date(o.created_at).toLocaleDateString('en-CA') === day)
      return { date: day, revenue: money(rows.reduce((s, o) => s + num(o.total), 0)), orders: rows.length }
    }),
    top_products: Object.entries(units).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([product_name, n]) => ({ product_name, units: n })),
    low_stock: load().products.filter((p) => p.stock <= S.low_stock).sort((a, b) => a.stock - b.stock).slice(0, 8).map((p) => ({ name: p.name, slug: p.slug, stock: p.stock })),
  }
}, { auth: true, staff: true })

/** Handles one API call the way Django would, after a short delay so loading states show. */
export async function demoRequest(path, { method = 'GET', body, token } = {}) {
  await new Promise((r) => setTimeout(r, import.meta.env.MODE === 'test' ? 0 : 120))
  load()
  const url = new URL(path, 'http://demo.local')
  const route = routes.find((r) => r.method === method && r.pattern.test(url.pathname))
  if (!route) {
    const known = routes.some((r) => r.pattern.test(url.pathname))
    fail(known ? 405 : 404, known ? `Method "${method}" not allowed.` : 'Not found.')
  }
  const user = userFromToken(token)
  if (route.auth && !user) fail(401, 'Authentication credentials were not provided.')
  if (route.staff && !user.is_staff) fail(403, 'You do not have permission to perform this action.')
  const out = route.handler({ body, query: url.searchParams, match: url.pathname.match(route.pattern), user })
  save()
  const data = out && typeof out === 'object' && 'status' in out && 'data' in out ? out.data : out
  return data === undefined ? null : JSON.parse(JSON.stringify(data))
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

/** Same printable invoice the Django template makes. */
export function demoInvoice(number) {
  const o = load().orders.find((x) => x.number === number)
  if (!o) return '<p>Order not found.</p>'
  const rows = o.items.map((i) => `<tr><td>${esc(i.product_name)}</td><td class="n">₹${i.unit_price}</td><td class="n">${i.quantity}</td><td class="n">₹${i.line_total}</td></tr>`).join('')
  const discount = num(o.discount) ? `<tr><td colspan="3" class="n muted">Discount (${esc(o.coupon_code)})</td><td class="n">-₹${o.discount}</td></tr>` : ''
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Invoice ${esc(o.number)}</title><style>
body{font-family:Inter,system-ui,sans-serif;color:#121735;max-width:720px;margin:32px auto;padding:0 16px}
h1{margin:0;font-size:28px}h1 span{color:#3d4fd6}
table{width:100%;border-collapse:collapse;margin:24px 0}th,td{text-align:left;padding:8px;border-bottom:1px solid #dfe3f3}
td.n,th.n{text-align:right}.muted{color:#4f5678}.tot td{font-weight:700;border:0}@media print{button{display:none}}
</style></head><body><h1>Shop<span>Flow</span></h1>
<p class="muted">Invoice for order <b>${esc(o.number)}</b> · ${new Date(o.created_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</p>
<p><b>Ship to</b><br>${esc(o.ship_name)}<br>${esc(o.ship_address).replace(/\n/g, '<br>')}<br>PIN ${esc(o.ship_pincode)} · ${esc(o.ship_phone)}</p>
<table><thead><tr><th>Item</th><th class="n">Price</th><th class="n">Qty</th><th class="n">Amount</th></tr></thead><tbody>${rows}
<tr><td colspan="3" class="n muted">Subtotal</td><td class="n">₹${o.subtotal}</td></tr>${discount}
<tr><td colspan="3" class="n muted">Delivery</td><td class="n">₹${o.delivery_fee}</td></tr>
<tr class="tot"><td colspan="3" class="n">Total</td><td class="n">₹${o.total}</td></tr></tbody></table>
<p class="muted">Payment: ${esc(o.payment_method_label)} (${esc(o.payment_status)}). This is a demo store; no real payment was taken.</p>
<button onclick="window.print()">Print / Save as PDF</button></body></html>`
}
