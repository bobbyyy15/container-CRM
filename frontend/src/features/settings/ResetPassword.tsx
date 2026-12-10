import { useState, type FormEvent } from 'react'
import { supabase } from '../../config/supabase'
import { toast } from '../../lib/notify'
import AuthShell, { IconLock, IconEye, IconArrow, IconAlert } from '../auth/AuthShell'
import { passwordStrength, MIN_PASSWORD } from '../auth/passwordStrength'
import PasswordMeter from '../auth/PasswordMeter'

// Rendered when Supabase's password-recovery link redirects back here (detected via the
// PASSWORD_RECOVERY auth event -- see App.tsx), and for someone arriving from an admin's
// invite link (mode "invite"). Either link already establishes a session; this sets the
// password. password_set marks an invited account as finished, so App stops showing this.
export default function ResetPassword({ onDone, mode = 'reset', email }: { onDone: () => void; mode?: 'reset' | 'invite'; email?: string }) {
  const invite = mode === 'invite'
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [show, setShow] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const strength = passwordStrength(password, email)
  // Don't flag the confirmation while it is still a correct start of the password.
  const mismatch = confirmPassword.length > 0 && confirmPassword !== password
    && (!password.startsWith(confirmPassword) || confirmPassword.length >= password.length)
  const matches = confirmPassword.length > 0 && confirmPassword === password

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setError('')
    if (strength.score === 0) {
      setError(password.length < MIN_PASSWORD ? `Use a password of at least ${MIN_PASSWORD} characters.` : `That password is ${strength.label.toLowerCase()}. ${strength.hint}`)
      return
    }
    if (password !== confirmPassword) {
      setError('The two passwords do not match.')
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
    <AuthShell>
      <h2 className="auth-h1">{invite ? 'Set your password' : 'Set a new password'}</h2>
      <p className="auth-lead">
        {invite
          ? <>You were invited to Container CRM{email ? <> as <strong className="auth-strong">{email}</strong></> : null}. Choose a password to finish setting up your account.</>
          : <>Choose a new password{email ? <> for <strong className="auth-strong">{email}</strong></> : null}.</>}
      </p>

      {error && (
        <div className="auth-alert err" role="alert">
          <IconAlert />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={submit} className="auth-form" noValidate>
        {/* Lets password managers file the new password under the right account. */}
        {email && <input type="email" name="username" autoComplete="username" value={email} readOnly hidden />}

        <div className="auth-field">
          <label htmlFor="new-password">
            {invite ? 'Password' : 'New password'}
            <span>At least {MIN_PASSWORD} characters</span>
          </label>
          <div className="auth-input-wrap">
            <IconLock />
            <input
              id="new-password"
              className="auth-input"
              type={show ? 'text' : 'password'}
              autoComplete="new-password"
              placeholder="Create a password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              aria-describedby="pw-strength"
              autoFocus
              required
            />
            <button
              type="button"
              className="auth-peek"
              onClick={() => setShow(v => !v)}
              aria-label={show ? 'Hide passwords' : 'Show passwords'}
            >
              <IconEye off={show} />
            </button>
          </div>
          <PasswordMeter id="pw-strength" password={password} email={email} />
        </div>

        <div className="auth-field">
          <label htmlFor="confirm-password">{invite ? 'Confirm password' : 'Confirm new password'}</label>
          <div className="auth-input-wrap">
            <IconLock />
            <input
              id="confirm-password"
              className={`auth-input${mismatch ? ' invalid' : ''}`}
              type={show ? 'text' : 'password'}
              autoComplete="new-password"
              placeholder="Type it again"
              value={confirmPassword}
              onChange={e => setConfirmPassword(e.target.value)}
              aria-invalid={mismatch || undefined}
              aria-describedby="pw-match"
              required
            />
          </div>
          <p className={`pw-hint${mismatch ? ' bad' : matches ? ' good' : ''}`} id="pw-match" aria-live="polite">
            {mismatch ? 'Doesn’t match yet.' : matches ? 'Passwords match.' : ' '}
          </p>
        </div>

        <button type="submit" className="auth-submit" disabled={loading}>
          {loading ? 'Saving…' : invite ? 'Set password and continue' : 'Update password'}
          {!loading && <IconArrow />}
        </button>
      </form>

      <div className="auth-foot">
        {invite ? 'Not you? ' : 'Changed your mind? '}
        <button type="button" className="auth-link" onClick={() => supabase.auth.signOut()}>
          Sign out
        </button>
      </div>
    </AuthShell>
  )
}
