import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Field } from '../components/Common.jsx'
import { DEMO } from '../lib/api.js'
import { useStore } from '../lib/store.jsx'

function useNext() {
  const [params] = useSearchParams()
  const next = params.get('next') || '/'
  return next.startsWith('/') && !next.startsWith('//') ? next : '/'
}

export function LoginPage() {
  const { login, toast } = useStore()
  const navigate = useNavigate()
  const next = useNext()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const user = await login(email.trim(), password)
      toast(`Welcome back, ${user.first_name || 'there'}`)
      navigate(next)
    } catch (err) {
      setError(err.status === 401 ? 'Email or password is wrong.' : err.message)
    } finally {
      setBusy(false)
    }
  }

  const fill = (em, pw) => { setEmail(em); setPassword(pw) }

  return (
    <div className="container narrow">
      <form className="card pad form auth" onSubmit={submit}>
        <h1>Log in</h1>
        <Field label="Email"><input className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        <Field label="Password"><input className="input" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        {error && <p className="field-error" role="alert">{error}</p>}
        <button className="btn btn-primary btn-block" disabled={busy}>{busy ? 'Logging in…' : 'Log in'}</button>
        <p className="muted small">New here? <Link to={`/register?next=${encodeURIComponent(next)}`}>Create an account</Link></p>
        <div className="demo-logins">
          <p className="small muted">{DEMO ? 'Preview accounts:' : 'Sample accounts (after running seed_demo):'}</p>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => fill('demo@shopflow.local', 'Demo@12345')}>Use customer account</button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => fill('admin@shopflow.local', 'Admin@12345')}>Use admin account</button>
        </div>
      </form>
    </div>
  )
}

export function RegisterPage() {
  const { register, toast } = useStore()
  const navigate = useNavigate()
  const next = useNext()
  const [form, setForm] = useState({ first_name: '', last_name: '', email: '', phone: '', password: '' })
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  const submit = async (e) => {
    e.preventDefault()
    const local = {}
    if (form.password.length < 8) local.password = 'Use at least 8 characters.'
    if (form.phone && !/^[6-9]\d{9}$/.test(form.phone)) local.phone = 'Enter a 10 digit mobile number.'
    setErrors(local)
    if (Object.keys(local).length) return
    setBusy(true)
    try {
      await register({ ...form, email: form.email.trim() })
      toast('Account created')
      navigate(next)
    } catch (err) {
      const fieldErrors = Object.fromEntries(Object.entries(err.errors || {}).map(([k, v]) => [k, [].concat(v)[0]]))
      setErrors(Object.keys(fieldErrors).length ? fieldErrors : { form: err.message })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="container narrow">
      <form className="card pad form auth" onSubmit={submit} noValidate>
        <h1>Create account</h1>
        <div className="row-2">
          <Field label="First name" error={errors.first_name}><input className="input" autoComplete="given-name" value={form.first_name} onChange={set('first_name')} /></Field>
          <Field label="Last name" error={errors.last_name}><input className="input" autoComplete="family-name" value={form.last_name} onChange={set('last_name')} /></Field>
        </div>
        <Field label="Email" error={errors.email}><input className="input" type="email" autoComplete="email" required value={form.email} onChange={set('email')} /></Field>
        <Field label="Mobile (optional)" error={errors.phone}><input className="input" inputMode="numeric" maxLength={10} autoComplete="tel-national" value={form.phone} onChange={set('phone')} /></Field>
        <Field label="Password" error={errors.password} hint="At least 8 characters, not too common."><input className="input" type="password" autoComplete="new-password" value={form.password} onChange={set('password')} /></Field>
        {errors.form && <p className="field-error" role="alert">{errors.form}</p>}
        <button className="btn btn-primary btn-block" disabled={busy}>{busy ? 'Creating…' : 'Create account'}</button>
        <p className="muted small">Already have an account? <Link to={`/login?next=${encodeURIComponent(next)}`}>Log in</Link></p>
      </form>
    </div>
  )
}
