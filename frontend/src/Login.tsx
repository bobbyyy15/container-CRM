import React, { useState } from 'react';
import { supabase } from './config/supabase'
import { signInWithGooglePopup } from './features/auth/googlePopup';
import { api } from './lib/api';
import { toast } from './lib/notify';
import PasswordMeter from './features/auth/PasswordMeter';
import { passwordStrength, MIN_PASSWORD } from './features/auth/passwordStrength';
import AuthShell, { IconMail, IconLock, IconUser, IconEye, IconArrow, IconCheck, IconAlert } from './features/auth/AuthShell';

export default function Login({ onLogin }: { onLogin: () => void }) {
  const [isRegistering, setIsRegistering] = useState(false);
  const [showForgot, setShowForgot] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const [identifier, setIdentifier] = useState('');

  // Registration fields
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');

  const [loading, setLoading] = useState(false);
  // An expired or already-used email link (invite or password reset) comes back here with
  // the reason in the address; say so instead of showing a blank login.
  const [error, setError] = useState(() => {
    const params = new URLSearchParams(window.location.hash.replace(/^#/, '') || window.location.search);
    const code = params.get('error_code');
    if (!code && !params.get('error_description')) return '';
    window.history.replaceState({}, document.title, window.location.pathname);
    return code === 'otp_expired'
      ? 'That link has expired or was already used. Ask your admin to send a new invite, or use Forgot password.'
      : params.get('error_description')?.replace(/\+/g, ' ') || 'That link did not work. Ask your admin for a new one.';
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
      if (isRegistering) {
        if (!email || !password || !username) {
          throw new Error("Email, username, and password are required.");
        }
        const strength = passwordStrength(password, email);
        if (strength.score === 0) {
          throw new Error(password.length < MIN_PASSWORD
            ? `Use a password of at least ${MIN_PASSWORD} characters.`
            : `That password is ${strength.label.toLowerCase()}. ${strength.hint}`);
        }

        // Supabase Signup
        const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: {
              username,
              full_name: fullName.trim() || undefined
            }
          }
        });

        if (signUpError) throw signUpError;

        // If email confirmation is required, signUp succeeds but returns no session --
        // there is nothing to log in to yet. Calling onLogin() here regardless was the
        // bug: it claimed success while the account couldn't actually sign in until the
        // confirmation link was clicked.
        if (!signUpData.session) {
          toast("Registration successful! Check your email to confirm your account before signing in.", 'success');
          setIsRegistering(false);
          setIdentifier(email);
        } else {
          onLogin();
        }

      } else {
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
      }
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

  const heading = showForgot ? 'Reset your password' : isRegistering ? 'Create your account' : 'Sign in to continue';
  const lead = showForgot
    ? 'We will email you a link to set a new password.'
    : isRegistering
      ? 'Register with your work email.'
      : 'Use your company account.';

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
            {isRegistering ? (
              <>
                <div className="auth-field">
                  <label htmlFor="auth-email">Email address</label>
                  <div className="auth-input-wrap">
                    <IconMail />
                    <input
                      id="auth-email"
                      className="auth-input"
                      type="email"
                      autoComplete="email"
                      placeholder="you@company.com"
                      value={email}
                      onChange={e => setEmail(e.target.value)}
                      required
                    />
                  </div>
                </div>
                <div className="auth-field">
                  <label htmlFor="auth-username">Username</label>
                  <div className="auth-input-wrap">
                    <IconUser />
                    <input
                      id="auth-username"
                      className="auth-input"
                      type="text"
                      autoComplete="username"
                      placeholder="jdelacruz"
                      value={username}
                      onChange={e => setUsername(e.target.value)}
                      required
                    />
                  </div>
                </div>
                <div className="auth-field">
                  <label htmlFor="auth-fullname">
                    Full name
                  </label>
                  <div className="auth-input-wrap">
                    <IconUser />
                    <input
                      id="auth-fullname"
                      className="auth-input"
                      type="text"
                      autoComplete="name"
                      placeholder="Juan Dela Cruz"
                      value={fullName}
                      onChange={e => setFullName(e.target.value)}
                    />
                  </div>
                </div>
              </>
            ) : (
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
            )}

            <div className="auth-field">
              <label htmlFor="auth-password">
                Password
                {isRegistering && <span>At least {MIN_PASSWORD} characters</span>}
              </label>
              <div className="auth-input-wrap">
                <IconLock />
                <input
                  id="auth-password"
                  className="auth-input"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={isRegistering ? 'new-password' : 'current-password'}
                  placeholder={isRegistering ? 'Create a password' : 'Enter your password'}
                  aria-describedby={isRegistering ? 'register-pw-strength' : undefined}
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
              {isRegistering && <PasswordMeter id="register-pw-strength" password={password} email={email} />}
            </div>

            {!isRegistering && (
              <div className="auth-row">
                <button
                  type="button"
                  className="auth-link"
                  onClick={() => { setShowForgot(true); setError(''); }}
                >
                  Forgot password?
                </button>
              </div>
            )}

            <button type="submit" className="auth-submit" disabled={loading}>
              {loading ? (isRegistering ? 'Creating account…' : 'Signing in…') : isRegistering ? 'Create account' : 'Sign in'}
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

          <div className="auth-foot">
            {isRegistering ? 'Already have an account? ' : "Don't have an account? "}
            <button type="button" className="auth-link" onClick={() => setIsRegistering(!isRegistering)}>
              {isRegistering ? 'Sign in' : 'Register'}
            </button>
          </div>
        </>
      )}
    </AuthShell>
  );
}
