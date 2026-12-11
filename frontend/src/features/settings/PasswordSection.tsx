import { useState, type FormEvent } from 'react';
import { supabase } from '../../config/supabase';
import { toast } from '../../lib/notify';
import { IconEye } from '../auth/AuthShell';
import PasswordMeter from '../auth/PasswordMeter';
import { passwordStrength, MIN_PASSWORD } from '../auth/passwordStrength';
import { hasPassword, otherProviders, type AccountUser } from '../auth/accountPassword';
import '../../styles/auth.css';

export default function PasswordSection({ user }: { user: AccountUser | undefined }) {
  const [hasPw, setHasPw] = useState(() => hasPassword(user));
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  // Set when Supabase wants the email code before changing the password ("Secure password
  // change" in Supabase, for sessions older than a day).
  const [codeSent, setCodeSent] = useState(false);
  const [code, setCode] = useState('');

  const providers = otherProviders(user);
  const strength = passwordStrength(password, user?.email);
  const mismatch = confirm.length > 0 && confirm !== password
    && (!password.startsWith(confirm) || confirm.length >= password.length);

  const close = () => {
    setOpen(false); setPassword(''); setConfirm(''); setShow(false);
    setError(''); setCodeSent(false); setCode('');
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (strength.score === 0) {
      setError(password.length < MIN_PASSWORD
        ? `Use a password of at least ${MIN_PASSWORD} characters.`
        : `That password is ${strength.label.toLowerCase()}. ${strength.hint}`);
      return;
    }
    if (password !== confirm) { setError('The two passwords do not match.'); return; }
    if (codeSent && !/^\d{6,10}$/.test(code.trim())) { setError('Enter the code from the email we sent you.'); return; }

    setSaving(true);
    try {
      const { error: updateError } = await supabase.auth.updateUser({
        password,
        data: { password_set: true },
        ...(codeSent ? { nonce: code.trim() } : {}),
      });
      if (updateError) {
        if ((updateError as { code?: string }).code === 'reauthentication_needed' || /reauthenticat/i.test(updateError.message)) {
          const { error: reauthError } = await supabase.auth.reauthenticate();
          if (reauthError) throw reauthError;
          setCodeSent(true);
          return;
        }
        if ((updateError as { code?: string }).code === 'same_password') {
          throw new Error('That is already your password. Choose a different one.');
        }
        throw updateError;
      }
      toast(hasPw ? 'Password changed.' : 'Password set. You can now also sign in with your email or username.', 'success');
      setHasPw(true);
      close();
    } catch (err: any) {
      setError(err?.message ?? 'Could not save the password.');
    } finally {
      setSaving(false);
    }
  };

  const viaOthers = providers.length ? providers.join(' or ') : null;
  const summary = hasPw
    ? <>You can sign in with your email or username and password{viaOthers ? <>, or with {viaOthers}</> : null}.</>
    : <>You sign in with {viaOthers ?? 'a sign-in link'}. Adding a password is encouraged as a backup way to sign in, using your email or username.</>;

  return (
    <div className="acct-pw">
      <div className="acct-row">
        <span className="acct-k">Password</span>
        <span className="acct-v acct-quiet">{summary}</span>
        <span className="acct-a">
          {!open && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setOpen(true)}>
              {hasPw ? 'Change' : 'Set a password'}
            </button>
          )}
        </span>
      </div>

      {open && (
        <form className="pw-section-form acct-pw-form" onSubmit={submit} noValidate>
          {/* Lets password managers file the new password under this account. */}
          {user?.email && <input type="email" name="username" autoComplete="username" value={user.email} readOnly hidden />}

          {error && <div className="pw-section-error" role="alert">{error}</div>}

          {codeSent ? (
            <div className="pw-field">
              <label className="form-label" htmlFor="pw-code">Code from your email</label>
              <input
                id="pw-code" className="inp pw-code" inputMode="numeric" autoComplete="one-time-code"
                value={code} onChange={e => setCode(e.target.value)} autoFocus placeholder="123456"
              />
              <p className="pw-hint">
                To keep your account safe, we emailed a code to <strong>{user?.email}</strong>. Enter it to finish.
              </p>
            </div>
          ) : (
            <>
              <div className="pw-field">
                <label className="form-label" htmlFor="pw-new">{hasPw ? 'New password' : 'Password'}</label>
                <div className="pw-input">
                  <input
                    id="pw-new" className="inp" type={show ? 'text' : 'password'} autoComplete="new-password"
                    value={password} onChange={e => setPassword(e.target.value)} autoFocus
                    aria-describedby="pw-section-strength"
                  />
                  <button type="button" className="pw-peek" onClick={() => setShow(v => !v)} aria-label={show ? 'Hide passwords' : 'Show passwords'}>
                    <IconEye off={show} />
                  </button>
                </div>
                <PasswordMeter id="pw-section-strength" password={password} email={user?.email} />
              </div>
              <div className="pw-field">
                <label className="form-label" htmlFor="pw-confirm">Confirm password</label>
                <input
                  id="pw-confirm" className="inp" type={show ? 'text' : 'password'} autoComplete="new-password"
                  value={confirm} onChange={e => setConfirm(e.target.value)} aria-invalid={mismatch || undefined}
                  aria-describedby="pw-section-match"
                />
                <p className={`pw-hint${mismatch ? ' bad' : confirm && confirm === password ? ' good' : ''}`} id="pw-section-match" aria-live="polite">
                  {mismatch ? 'Doesn’t match yet.' : confirm && confirm === password ? 'Passwords match.' : ' '}
                </p>
              </div>
            </>
          )}

          <div className="pw-section-actions">
            <button type="button" className="btn btn-ghost btn-sm" onClick={close} disabled={saving}>Cancel</button>
            <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>
              {saving ? 'Saving…' : codeSent ? 'Confirm and save' : hasPw ? 'Change password' : 'Set password'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
