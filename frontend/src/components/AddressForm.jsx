import { useState } from 'react'
import { api } from '../lib/api.js'
import { Field } from './Common.jsx'

const EMPTY = { full_name: '', phone: '', line1: '', line2: '', city: '', state: '', pincode: '' }

export default function AddressForm({ onSaved, onCancel, initial }) {
  const [form, setForm] = useState({ ...EMPTY, ...initial })
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  const submit = async (e) => {
    e.preventDefault()
    const local = {}
    if (!/^[6-9]\d{9}$/.test(form.phone)) local.phone = 'Enter a 10 digit mobile number.'
    if (!/^[1-9]\d{5}$/.test(form.pincode)) local.pincode = 'Enter a 6 digit PIN code.'
    ;['full_name', 'line1', 'city', 'state'].forEach((k) => { if (!form[k].trim()) local[k] = 'Required.' })
    setErrors(local)
    if (Object.keys(local).length) return
    setBusy(true)
    try {
      const saved = initial?.id ? await api.updateAddress(initial.id, form) : await api.addAddress(form)
      onSaved(saved)
    } catch (err) {
      setErrors(Object.fromEntries(Object.entries(err.errors || { line1: [err.message] }).map(([k, v]) => [k, [].concat(v)[0]])))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="form address-form" onSubmit={submit} noValidate>
      <div className="row-2">
        <Field label="Full name" error={errors.full_name}><input className="input" autoComplete="name" value={form.full_name} onChange={set('full_name')} /></Field>
        <Field label="Mobile number" error={errors.phone}><input className="input" inputMode="numeric" autoComplete="tel-national" maxLength={10} value={form.phone} onChange={set('phone')} /></Field>
      </div>
      <Field label="House / street" error={errors.line1}><input className="input" autoComplete="address-line1" value={form.line1} onChange={set('line1')} /></Field>
      <Field label="Landmark (optional)" error={errors.line2}><input className="input" autoComplete="address-line2" value={form.line2} onChange={set('line2')} /></Field>
      <div className="row-3">
        <Field label="City" error={errors.city}><input className="input" autoComplete="address-level2" value={form.city} onChange={set('city')} /></Field>
        <Field label="State" error={errors.state}><input className="input" autoComplete="address-level1" value={form.state} onChange={set('state')} /></Field>
        <Field label="PIN code" error={errors.pincode}><input className="input" inputMode="numeric" autoComplete="postal-code" maxLength={6} value={form.pincode} onChange={set('pincode')} /></Field>
      </div>
      <div className="row-actions">
        <button className="btn btn-primary" disabled={busy}>Save address</button>
        {onCancel && <button type="button" className="btn btn-ghost" onClick={onCancel}>Cancel</button>}
      </div>
    </form>
  )
}
