import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it } from 'vitest'
import App from '../App.jsx'
import { resetDemo } from '../demo/demoServer.js'
import { StoreProvider } from '../lib/store.jsx'

function renderAt(path = '/') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <StoreProvider><App /></StoreProvider>
    </MemoryRouter>,
  )
}

async function logInAsCustomer(user) {
  await user.click(await screen.findByRole('button', { name: 'Use customer account' }))
  await user.click(screen.getByRole('button', { name: 'Log in' }))
}

describe('ShopFlow app (against the in-browser demo API)', () => {
  beforeEach(() => {
    resetDemo()
    document.documentElement.dataset.theme = 'dark'
  })

  it('shows the catalog and switches between dark and light mode', async () => {
    const user = userEvent.setup()
    renderAt('/')
    expect(await screen.findByText('Atomic Habits')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Switch to light mode' }))
    expect(document.documentElement.dataset.theme).toBe('light')
    expect(screen.getByRole('button', { name: 'Switch to dark mode' })).toBeInTheDocument()
  })

  it('searches products from the header', async () => {
    const user = userEvent.setup()
    renderAt('/')
    await screen.findByText('Atomic Habits')
    const search = screen.getByRole('searchbox', { name: 'Search products' })
    await user.type(search, 'atomic{Enter}')
    await waitFor(() => expect(screen.getAllByRole('heading', { level: 3 })).toHaveLength(1))
  })

  it('keeps a guest cart, then logs in and places a cash on delivery order', async () => {
    const user = userEvent.setup()
    renderAt('/')
    const title = await screen.findByText('Atomic Habits')
    const card = title.closest('.product-card')
    await user.click(within(card).getByRole('button', { name: 'Add to cart' }))
    await waitFor(() => expect(screen.getByRole('link', { name: 'Cart, 1 items' })).toBeInTheDocument())

    await user.click(screen.getByRole('link', { name: 'Cart, 1 items' }))
    await user.click(await screen.findByRole('button', { name: 'Log in to checkout' }))
    await logInAsCustomer(user)
    await waitFor(() => expect(screen.getByRole('link', { name: 'Cart, 1 items' })).toBeInTheDocument())

    // Logging in from the cart goes straight on to checkout.
    await user.click(await screen.findByRole('button', { name: 'Place order' }))
    expect((await screen.findAllByText(/Order placed/i, {}, { timeout: 3000 })).length).toBeGreaterThan(0)
    expect(screen.getByRole('link', { name: 'Cart, 0 items' })).toBeInTheDocument()
  })

  it('shows a clear message for a wrong password', async () => {
    const user = userEvent.setup()
    renderAt('/login')
    await user.type(await screen.findByLabelText('Email'), 'demo@shopflow.local')
    await user.type(screen.getByLabelText('Password'), 'wrong-pass')
    await user.click(screen.getByRole('button', { name: 'Log in' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Email or password is wrong.')
  })

  it('sends logged-out visitors from the orders page to log in', async () => {
    renderAt('/orders')
    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument()
  })
})
