import { beforeEach, describe, expect, it } from 'vitest'
import { demoInvoice, demoRequest, resetDemo } from '../demo/demoServer.js'

const call = (path, opts) => demoRequest(path, opts)
async function login(email = 'demo@shopflow.local', password = 'Demo@12345') {
  const data = await call('/api/auth/login/', { method: 'POST', body: { email, password } })
  return data.access
}

describe('demo API', () => {
  beforeEach(() => resetDemo())

  it('lists products with paging, search and sorting', async () => {
    const page = await call('/api/products/')
    expect(page.count).toBe(22)
    expect(page.results).toHaveLength(12)
    expect(page.next).toContain('page=2')
    const cheap = await call('/api/products/?ordering=price')
    const prices = cheap.results.map((p) => Number(p.price))
    expect(prices).toEqual([...prices].sort((a, b) => a - b))
    const found = await call('/api/products/?search=atomic')
    expect(found.results[0].name).toBe('Atomic Habits')
  })

  it('rejects a wrong password and protected calls without login', async () => {
    await expect(login('demo@shopflow.local', 'nope')).rejects.toMatchObject({ status: 401 })
    await expect(call('/api/cart/')).rejects.toMatchObject({ status: 401 })
  })

  it('places a COD order with a coupon, takes stock and restores it on cancel', async () => {
    const token = await login()
    const before = (await call('/api/products/penguin-atomic-habits/')).stock
    await call('/api/cart/items/', { method: 'POST', body: { product: 'penguin-atomic-habits', quantity: 5 }, token })
    const quote = await call('/api/orders/quote/', { method: 'POST', body: { coupon_code: 'welcome10' }, token })
    expect(quote).toMatchObject({ subtotal: '2495.00', discount: '249.50', delivery_fee: '0.00', total: '2245.50', coupon: 'WELCOME10' })
    const [address] = await call('/api/auth/addresses/', { token })
    const order = await call('/api/orders/checkout/', { method: 'POST', body: { address_id: address.id, payment_method: 'cod', coupon_code: 'WELCOME10' }, token })
    expect(order.status).toBe('confirmed')
    expect((await call('/api/products/penguin-atomic-habits/')).stock).toBe(before - 5)
    expect((await call('/api/cart/', { token })).items).toHaveLength(0)
    const cancelled = await call(`/api/orders/${order.number}/cancel/`, { method: 'POST', token })
    expect(cancelled.status).toBe('cancelled')
    expect((await call('/api/products/penguin-atomic-habits/')).stock).toBe(before)
    expect(demoInvoice(order.number)).toContain(order.number)
  })

  it('adds delivery fee under ₹999 and caps quantity at stock and 10', async () => {
    const token = await login()
    const cart = await call('/api/cart/items/', { method: 'POST', body: { product: 'penguin-atomic-habits', quantity: 1 }, token })
    expect(cart.delivery_fee).toBe('49.00')
    await expect(call('/api/cart/items/', { method: 'POST', body: { product: 'penguin-atomic-habits', quantity: 10 }, token }))
      .rejects.toThrow('at most 10')
  })

  it('pays a demo online order and lets only staff move it forward', async () => {
    const token = await login()
    await call('/api/cart/items/', { method: 'POST', body: { product: 'penguin-atomic-habits', quantity: 2 }, token })
    const [address] = await call('/api/auth/addresses/', { token })
    const order = await call('/api/orders/checkout/', { method: 'POST', body: { address_id: address.id, payment_method: 'demo_online' }, token })
    expect(order.status).toBe('pending')
    const paid = await call(`/api/orders/${order.number}/pay/`, { method: 'POST', token })
    expect(paid).toMatchObject({ status: 'confirmed', payment_status: 'paid' })
    await expect(call(`/api/orders/${order.number}/status/`, { method: 'POST', body: { status: 'packed' }, token })).rejects.toMatchObject({ status: 403 })
    const admin = await login('admin@shopflow.local', 'Admin@12345')
    const packed = await call(`/api/orders/${order.number}/status/`, { method: 'POST', body: { status: 'packed' }, token: admin })
    expect(packed.status).toBe('packed')
    await expect(call(`/api/orders/${order.number}/status/`, { method: 'POST', body: { status: 'delivered' }, token: admin })).rejects.toThrow("Can't move")
    const stats = await call('/api/dashboard/', { token: admin })
    expect(stats.orders).toBeGreaterThanOrEqual(3)
  })

  it('registers a new shopper and stops duplicate emails', async () => {
    const data = await call('/api/auth/register/', { method: 'POST', body: { email: 'new@example.com', password: 'Strong@123', first_name: 'Neha' } })
    expect(data.user.email).toBe('new@example.com')
    await expect(call('/api/auth/register/', { method: 'POST', body: { email: 'NEW@example.com', password: 'Strong@123' } }))
      .rejects.toMatchObject({ errors: { email: expect.any(Array) } })
  })
})
