import { useState, useEffect, useRef, lazy, Suspense } from 'react'
import { supabase } from './config/supabase'
import { api } from './lib/api'
import { ToastHost } from './lib/notify'
import Login from './Login'
import AuthTransition, { measureLoginLogo, type LogoRect } from './features/auth/AuthTransition'
import { GOOGLE_REDIRECT_FLAG, saveGoogleConnection } from './features/auth/googlePopup'
import PendingApproval from './features/auth/PendingApproval'
import { loadAppSettings } from './hooks/useAppSettings'
import { hasPassword, otherProviders } from './features/auth/accountPassword'

// Ask for the one-time "set a password" reminder at most once per page load. The server
// decides whether it's needed and never creates it twice.
let passwordSuggestionAsked = false
let accountSetupAsked = false

const ResetPassword = lazy(() => import('./features/settings/ResetPassword'))

// The workspace is a separate download so the login page doesn't wait for it. It starts
// loading straight away in the background, so it's normally ready by the time someone
// signs in (or, when they're already signed in, by the time their profile has loaded).
const loadAppShell = () => import('./app/AppShell')
const AppShell = lazy(loadAppShell)
loadAppShell().catch(() => {})

/** The sign-in flood: `covered` flips once the blue fills the screen and the workspace can mount. */
type Flood = { from: LogoRect | null; covered: boolean }

export default function App() {

  const [session, setSession] = useState<any>(null)
  const [authChecking, setAuthChecking] = useState(true)
  const [isPasswordRecovery, setIsPasswordRecovery] = useState(false)
  const [currentProfile, setCurrentProfile] = useState<{ role?: string; pic_name?: string | null } | null>(null)
  // Signed in, but the account is inactive (waiting for approval, or deactivated).
  const [inactive, setInactive] = useState(false)
  const [flood, setFlood] = useState<Flood | null>(null)
  // The auth listener is registered once, so it reads these through refs.
  const sessionRef = useRef<any>(null)
  const checkingRef = useRef(true)

  useEffect(() => {
    if (!session) { setCurrentProfile(null); setInactive(false); return }
    api.get('/auth/me').then(res => {
      const p = res.data.data
      setInactive(false)
      setCurrentProfile(p)
      // System settings used outside React (company details on PDF exports).
      loadAppSettings().catch(() => {})
    }).catch(err => {
      if (err.response?.data?.error?.code === 'PROFILE_INACTIVE') setInactive(true)
      else console.error(err)
    })
  }, [session])

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      // Back from a full-page Google redirect (the popup was blocked): save the
      // Google connection and arrive under the flood, already covered.
      if (sessionStorage.getItem(GOOGLE_REDIRECT_FLAG)) {
        sessionStorage.removeItem(GOOGLE_REDIRECT_FLAG)
        if (session) {
          void saveGoogleConnection(session)
          setFlood({ from: null, covered: false })
        }
      }
      sessionRef.current = session
      checkingRef.current = false
      setSession(session)
      setAuthChecking(false)
    })

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      // Clicking a "reset password" email link redirects back here with a temporary session
      // and this event -- show the set-new-password screen instead of dropping the user
      // straight into the app on whatever page they land on.
      if (event === 'PASSWORD_RECOVERY') setIsPasswordRecovery(true)
      // Signing in from the login screen: flood from its logo before it unmounts.
      else if (event === 'SIGNED_IN' && session && !sessionRef.current && !checkingRef.current) {
        setFlood({ from: measureLoginLogo(), covered: false })
      }
      sessionRef.current = session
      setSession(session)
    })

    return () => subscription.unsubscribe()
  }, [])

  // Fade out the startup screen (index.html) once there is something whole to
  // show: the login, or the workspace with its profile loaded so the sidebar and
  // role-based pages don't appear half-empty. A ceiling covers a hung request.
  // Arrived from an admin's invite link and hasn't chosen a password yet. Someone who
  // signed in with Google instead doesn't need one.
  const sessionUser = session?.user
  const needsInvitePassword = Boolean(
    sessionUser?.invited_at
    && !sessionUser.user_metadata?.password_set
    // Mirrors isPendingInvite in backend/src/utils/invites.ts.
    && ![...(sessionUser.identities ?? []).map((identity: { provider: string }) => identity.provider), ...((sessionUser.app_metadata?.providers as string[] | undefined) ?? [])]
      .some(provider => provider !== 'email'),
  )
  const booted = !authChecking && (!session || isPasswordRecovery || needsInvitePassword || currentProfile !== null || inactive)
  useEffect(() => {
    const boot = document.getElementById('boot')
    if (!boot) return
    const dismiss = () => {
      if (boot.classList.contains('done')) return
      boot.classList.add('done')
      const remove = () => boot.remove()
      boot.addEventListener('transitionend', remove, { once: true })
      window.setTimeout(remove, 400)
    }
    if (booted) { dismiss(); return }
    const ceiling = window.setTimeout(dismiss, 5000)
    return () => window.clearTimeout(ceiling)
  }, [booted])

  const overlay = flood && (
    <AuthTransition
      from={flood.from}
      ready={currentProfile !== null || inactive}
      onCovered={() => setFlood(f => f && { ...f, covered: true })}
      onDone={() => setFlood(null)}
    />
  )

  // People who only sign in with Google get a one-time reminder that a password is a
  // useful backup (see NotificationController.suggestPassword).
  const signedInUser = session?.user
  useEffect(() => {
    if (!currentProfile || !signedInUser || passwordSuggestionAsked || hasPassword(signedInUser) || !otherProviders(signedInUser).length) return
    passwordSuggestionAsked = true
    api.post('/notifications/password-suggestion').catch(() => { passwordSuggestionAsked = false })
  }, [currentProfile, signedInUser])

  // Until someone opens Account settings, each new sign-in brings a reminder to add a
  // picture, their full name and their preferences (NotificationController.suggestAccountSetup).
  useEffect(() => {
    if (!currentProfile || !signedInUser || accountSetupAsked || signedInUser.user_metadata?.account_settings_seen_at) return
    accountSetupAsked = true
    api.post('/notifications/account-setup').catch(() => { accountSetupAsked = false })
  }, [currentProfile, signedInUser])

  // The startup screen in index.html covers this.
  if (authChecking) return null
  if (isPasswordRecovery || needsInvitePassword) return (
    <>
      <Suspense fallback={<div className="loading-row"><span className="spinner" />Loading…</div>}>
        <ResetPassword
          mode={isPasswordRecovery ? 'reset' : 'invite'}
          email={sessionUser?.email}
          onDone={() => setIsPasswordRecovery(false)}
        />
      </Suspense>
      <ToastHost />
    </>
  );
  // Keep the login on screen until the flood covers it. The overlay stays in the
  // same slot across the swap so it isn't remounted mid-animation.
  const showLogin = !session || (flood && !flood.covered)
  return (
    <>
      {showLogin ? <><Login onLogin={() => {}} /><ToastHost /></>
        : inactive ? <PendingApproval email={session?.user?.email} />
        : (
          <Suspense fallback={<div className="loading-row"><span className="spinner" />Loading…</div>}>
            <AppShell session={session} currentProfile={currentProfile} />
          </Suspense>
        )}
      {overlay}
    </>
  )
}
