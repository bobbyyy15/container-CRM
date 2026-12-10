import { useState, type FormEvent } from 'react'
import { supabase } from '../../config/supabase'
import { toast } from '../../lib/notify'

// Rendered when Supabase's password-recovery link redirects back here (detected via the
// PASSWORD_RECOVERY auth event -- see App.tsx), and for someone arriving from an admin's
// invite link (mode "invite"). Either link already establishes a session; this sets the
// password. password_set marks an invited account as finished, so App stops showing this.
export default function ResetPassword({ onDone, mode = 'reset', email }: { onDone: () => void; mode?: 'reset' | 'invite'; email?: string }) {
  const invite = mode === 'invite'
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setError('')
    if (password.length < 6) {
      setError('Password must be at least 6 characters.')
      return
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.')
      return
    }
    setLoading(true)
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password, data: { password_set: true } })
      if (updateError) throw updateError
      toast(invite ? 'Password set. Welcome to Container CRM.' : 'Password updated. You are now signed in with your new password.', 'success')
      onDone()
    } catch (err: any) {
      setError(err.message ?? 'Could not update the password.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div style={{ minHeight: '100%', position: 'fixed', inset: 0, overflowY: 'auto', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--bg)' }}>
      <div className="card" style={{ width: 400, padding: 32 }}>
        <div style={{ textAlign: 'center', marginBottom: 24 }}>
          <div style={{ width: 48, height: 48, background: 'var(--brand)', borderRadius: 12, margin: '0 auto 16px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'white', fontWeight: 800, fontSize: 24 }}>C</div>
          <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--t1)' }}>{invite ? 'Set your password' : 'Set a new password'}</div>
          <div style={{ fontSize: 13, color: 'var(--t4)', marginTop: 4, lineHeight: 1.5 }}>
            {invite
              ? <>You were invited to Container CRM{email ? <> as <strong style={{ color: 'var(--t2)' }}>{email}</strong></> : null}. Choose a password to finish setting up your account.</>
              : 'Choose a new password for your account.'}
          </div>
        </div>

        {error && (
          <div style={{ padding: 12, background: 'var(--red-bg)', color: 'var(--red)', fontSize: 13, borderRadius: 8, marginBottom: 16 }}>
            {error}
          </div>
        )}

        <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--t3)', marginBottom: 6 }}>{invite ? 'Password' : 'New password'}</label>
            <input type="password" value={password} onChange={e => setPassword(e.target.value)} style={{ width: '100%', padding: '8px 12px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--t1)', boxSizing: 'border-box' }} required />
          </div>
          <div>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--t3)', marginBottom: 6 }}>{invite ? 'Confirm password' : 'Confirm new password'}</label>
            <input type="password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} style={{ width: '100%', padding: '8px 12px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--surface)', color: 'var(--t1)', boxSizing: 'border-box' }} required />
          </div>
          <button type="submit" disabled={loading} style={{ width: '100%', padding: '10px', background: 'var(--brand)', color: 'white', border: 'none', borderRadius: 8, fontWeight: 600, cursor: loading ? 'not-allowed' : 'pointer', marginTop: 8 }}>
            {loading ? 'Saving…' : invite ? 'Set password and continue' : 'Update password'}
          </button>
        </form>
      </div>
    </div>
  )
}
