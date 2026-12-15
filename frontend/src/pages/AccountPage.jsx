import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import AddressForm from '../components/AddressForm.jsx'
import { Empty, Field, Spinner } from '../components/Common.jsx'
import { api } from '../lib/api.js'
import { useStore } from '../lib/store.jsx'

export default function AccountPage() {
  const { user, setUser, toast } = useStore()
  const [profile, setProfile] = useState(null)
  const [addresses, setAddresses] = useState(null)
  const [editing, setEditing] = useState(null) // address object, {} for new, or null
  const [pw, setPw] = useState({ old_password: '', new_password: '' })
  const [pwError, setPwError] = useState('')

  useEffect(() => {
    if (!user) return
    setProfile({ first_name: user.first_name, last_name: user.last_name, phone: user.phone || '' })
    api.addresses().then(setAddresses)
  }, [user])

  if (!user) return <div className="container"><Empty title="Your account" action={<Link className="btn btn-primary" to="/login?next=/account">Log in</Link>} /></div>
  if (!profile || !addresses) return <div className="container"><Spinner /></div>

  const saveProfile = async (e) => {
    e.preventDefault()
    try {
      setUser(await api.updateMe(profile))
      toast('Profile saved')
    } catch (err) {
      toast(err.message, 'bad')
    }
  }

  const changePw = async (e) => {
    e.preventDefault()
    setPwError('')
    try {
      await api.changePassword(pw)
      setPw({ old_password: '', new_password: '' })
      toast('Password changed')
    } catch (err) {
      setPwError(err.message)
    }
  }

  const reload = () => api.addresses().then(setAddresses)

  return (
    <div className="container">
      <h1>Account</h1>
      <div className="two-col even">
        <div className="stack">
          <form className="card pad form" onSubmit={saveProfile}>
            <h2>Profile</h2>
            <p className="muted small">{user.email}</p>
            <div className="row-2">
              <Field label="First name"><input className="input" value={profile.first_name} onChange={(e) => setProfile({ ...profile, first_name: e.target.value })} /></Field>
              <Field label="Last name"><input className="input" value={profile.last_name} onChange={(e) => setProfile({ ...profile, last_name: e.target.value })} /></Field>
            </div>
            <Field label="Mobile"><input className="input" inputMode="numeric" maxLength={10} value={profile.phone} onChange={(e) => setProfile({ ...profile, phone: e.target.value })} /></Field>
            <button className="btn btn-primary">Save profile</button>
          </form>
          <form className="card pad form" onSubmit={changePw}>
            <h2>Change password</h2>
            <Field label="Current password"><input className="input" type="password" autoComplete="current-password" value={pw.old_password} onChange={(e) => setPw({ ...pw, old_password: e.target.value })} /></Field>
            <Field label="New password"><input className="input" type="password" autoComplete="new-password" value={pw.new_password} onChange={(e) => setPw({ ...pw, new_password: e.target.value })} /></Field>
            {pwError && <p className="field-error">{pwError}</p>}
            <button className="btn btn-ghost" disabled={!pw.old_password || !pw.new_password}>Change password</button>
          </form>
        </div>
        <section className="card pad">
          <h2>Saved addresses</h2>
          {addresses.map((a) => (
            <div key={a.id} className="address-row">
              <div className="grow">
                <b>{a.full_name}</b> {a.is_default && <span className="badge tone-info">Default</span>}
                <div className="small muted">{a.line1}{a.line2 ? `, ${a.line2}` : ''}, {a.city}, {a.state} {a.pincode} · {a.phone}</div>
              </div>
              {!a.is_default && <button className="btn btn-ghost btn-sm" onClick={() => api.updateAddress(a.id, { is_default: true }).then(reload)}>Make default</button>}
              <button className="btn btn-ghost btn-sm" onClick={() => setEditing(a)}>Edit</button>
              <button className="btn btn-ghost btn-sm danger-text" onClick={() => api.deleteAddress(a.id).then(reload)}>Delete</button>
            </div>
          ))}
          {editing ? (
            <AddressForm key={editing.id || 'new'} initial={editing} onSaved={() => { setEditing(null); reload(); toast('Address saved') }} onCancel={() => setEditing(null)} />
          ) : (
            <button className="btn btn-ghost btn-sm" onClick={() => setEditing({})}>+ Add address</button>
          )}
        </section>
      </div>
    </div>
  )
}
