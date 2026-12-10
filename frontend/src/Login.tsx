import React, { useState } from 'react';
import { supabase } from './config/supabase'
import { signInWithGooglePopup } from './features/auth/googlePopup';
import { api } from './lib/api';
import { readUrlAuthError, friendlyAuthError } from './features/auth/authErrors';
import AuthShell, { IconMail, IconLock, IconEye, IconArrow, IconCheck, IconAlert } from './features/auth/AuthShell';

export default function Login({ onLogin }: { onLogin: () => void }) {
  const [showForgot, setShowForgot] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  // An expired or already-used email link (invite or password reset) comes back here with
  // the reason in the address; say so instead of showing a blank login.
  const [error, setError] = useState(() => {
    const urlErr = readUrlAuthError();
    if (!urlErr) return '';
    window.history.replaceState({}, document.title, window.location.pathname);
    return friendlyAuthError(urlErr) ?? '';
  });
  const [showPassword, setShowPassword] = useState(false);

  // resetPasswordForEmail() needs a real email -- reuse the same username-or-email
  // resolution as sign-in, since the "Forgot password?" field also accepts either.
  const resolveEmail = async (value: string) => {
    const trimmed = value.trim();
    if (trimmed.includes('@')) return trimmed;
    const response = await api.post('/auth/resolve-login', { identifier: trimmed });
    return response.data.data.email as string;
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const targetEmail = await resolveEmail(identifier);
      const { error: resetError } = await supabase.auth.resetPasswordForEmail(targetEmail, {
        redirectTo: window.location.origin,
      });
      if (resetError) throw resetError;
      setResetSent(true);
    } catch (err: any) {
      // Don't reveal whether the account exists via a different error for "not found" --
      // resolveEmail's 404 and Supabase's own errors both just show a generic message.
      setError(err.response?.data?.error?.message ?? err.message ?? 'Could not send the reset email.');
    } finally {
      setLoading(false);
    }
  };

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      if (!identifier || !password) {
        throw new Error("Please enter your email or username and password.");
      }

      // Supabase Auth only signs in by email, but this CRM allows logging in with either
      // email or username -- resolve a username to its email first.
      let loginEmail = identifier.trim();
      if (!loginEmail.includes('@')) {
        const response = await api.post('/auth/resolve-login', { identifier: loginEmail });
        loginEmail = response.data.data.email;
      }

      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: loginEmail,
        password
      });

      if (signInError) throw signInError;
      onLogin();
    } catch (err: any) {
      setError(err.response?.data?.error?.message ?? err.message ?? 'An unexpected error occurred.');
    } finally {
      setLoading(false);
    }
  };

  // Google opens in a popup (see googlePopup.ts). Signing in there updates the
  // session for this window too, and App moves on to the workspace by itself.
  const [googleWaiting, setGoogleWaiting] = useState(false);
  const handleGoogle = () => {
    setError('');
    setGoogleWaiting(true);
    // No await before this call: the popup must open inside the click.
    signInWithGooglePopup().then(result => {
      if (result.status === 'error') setError(result.message);
      if (result.status !== 'redirecting') setGoogleWaiting(false);
    });
  };

  const heading = showForgot ? 'Reset your password' : 'Sign in to continue';
  const lead = showForgot ? 'We will email you a link to set a new password.' : 'Use your company account.';

  return (
    <AuthShell>
      <h2 className="auth-h1">{heading}</h2>
      <p className="auth-lead">{lead}</p>

      {error && (
        <div className="auth-alert err" role="alert">
          <IconAlert />
          <span>{error}</span>
        </div>
      )}

      {showForgot ? (
        resetSent ? (
          <>
            <div className="auth-alert ok">
              <IconCheck />
              <span>
                If an account matches that email or username, a password reset link has
                been sent. Check your inbox.
              </span>
            </div>
            <div className="auth-foot">
              <button
                type="button"
                className="auth-link"
                onClick={() => { setShowForgot(false); setResetSent(false); setError(''); }}
              >
                Back to sign in
              </button>
            </div>
          </>
        ) : (
          <form onSubmit={handleForgotPassword} className="auth-form">
            <div className="auth-field">
              <label htmlFor="auth-reset-id">Email or username</label>
              <div className="auth-input-wrap">
                <IconMail />
                <input
                  id="auth-reset-id"
                  className="auth-input"
                  type="text"
                  autoComplete="username"
                  placeholder="you@company.com"
                  value={identifier}
                  onChange={e => setIdentifier(e.target.value)}
                  required
                />
              </div>
            </div>
            <button type="submit" className="auth-submit" disabled={loading}>
              {loading ? 'Sending…' : 'Send reset link'}
              {!loading && <IconArrow />}
            </button>
            <div className="auth-foot">
              <button
                type="button"
                className="auth-link"
                onClick={() => { setShowForgot(false); setError(''); }}
              >
                Back to sign in
              </button>
            </div>
          </form>
        )
      ) : (
        <>
          <form onSubmit={handleAuth} className="auth-form">
            <div className="auth-field">
              <label htmlFor="auth-identifier">Email or username</label>
              <div className="auth-input-wrap">
                <IconMail />
                <input
                  id="auth-identifier"
                  className="auth-input"
                  type="text"
                  autoComplete="username"
                  placeholder="you@company.com"
                  value={identifier}
                  onChange={e => setIdentifier(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="auth-field">
              <label htmlFor="auth-password">
                Password
              </label>
              <div className="auth-input-wrap">
                <IconLock />
                <input
                  id="auth-password"
                  className="auth-input"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  required
                />
                <button
                  type="button"
                  className="auth-peek"
                  onClick={() => setShowPassword(v => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  <IconEye off={showPassword} />
                </button>
              </div>
            </div>

              <div className="auth-row">
                <button
                  type="button"
                  className="auth-link"
                  onClick={() => { setShowForgot(true); setError(''); }}
                >
                  Forgot password?
                </button>
              </div>

            <button type="submit" className="auth-submit" disabled={loading}>
              {loading ? 'Signing in…' : 'Sign in'}
              {!loading && <IconArrow />}
            </button>
          </form>

          <div className="auth-divider"><span>or</span></div>

          <button type="button" className="auth-google" onClick={handleGoogle} disabled={googleWaiting} aria-busy={googleWaiting || undefined}>
            <img
              src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg"
              alt=""
              width={18}
              height={18}
            />
            {googleWaiting ? 'Waiting for Google…' : 'Continue with Google'}
          </button>

          {/* Accounts are invite-only: admins add people from Users, and Supabase has
              new sign-ups turned off (that also stops Google creating accounts). */}
          <div className="auth-foot">New here? Ask your admin to invite you.</div>
        </>
      )}
    </AuthShell>
  );
}
