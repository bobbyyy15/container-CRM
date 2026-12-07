import { useState, useEffect, useRef, lazy, Suspense } from 'react'
import { supabase } from './config/supabase'
import { api } from './lib/api'
import { ToastHost } from './lib/notify'
import Login from './Login'
import AppShell from './app/AppShell'
import AuthTransition, { measureLoginLogo, type LogoRect } from './features/auth/AuthTransition'
import { GOOGLE_REDIRECT_FLAG, saveGoogleConnection } from './features/auth/googlePopup'

const ResetPassword = lazy(() => import('./features/settings/ResetPassword'))

/** The sign-in flood: `covered` flips once the blue fills the screen and the workspace can mount. */
type Flood = { from: LogoRect | null; covered: boolean }

export default function App() {

  const [session, setSession] = useState<any>(null)
  const [authChecking, setAuthChecking] = useState(true)
  const [isPasswordRecovery, setIsPasswordRecovery] = useState(false)
  const [currentProfile, setCurrentProfile] = useState<{ role?: string } | null>(null)
  const [flood, setFlood] = useState<Flood | null>(null)
  // The auth listener is registered once, so it reads these through refs.
  const sessionRef = useRef<any>(null)
  const checkingRef = useRef(true)

  useEffect(() => {
    if (!session) { setCurrentProfile(null); return }
    api.get('/auth/me').then(res => {
      const p = res.data.data
      setCurrentProfile(p)
    }).catch(console.error)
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

  const overlay = flood && (
    <AuthTransition
      from={flood.from}
      ready={currentProfile !== null}
      onCovered={() => setFlood(f => f && { ...f, covered: true })}
      onDone={() => setFlood(null)}
    />
  )

  if (authChecking) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', position: 'fixed', inset: 0, background: 'var(--bg, #f8fafc)', gap: 12 }}>
        <span className="spinner" style={{ width: 28, height: 28 }} />
        <span style={{ fontSize: 13, color: 'var(--t3, #64748b)', fontWeight: 500 }}>Initializing Container CRM…</span>
      </div>
    );
  }
  if (isPasswordRecovery) return (
    <>
      <Suspense fallback={<div className="loading-row"><span className="spinner" />Loading…</div>}>
        <ResetPassword onDone={() => setIsPasswordRecovery(false)} />
      </Suspense>
      <ToastHost />
    </>
  );
  // Keep the login on screen until the flood covers it. The overlay stays in the
  // same slot across the swap so it isn't remounted mid-animation.
  const showLogin = !session || (flood && !flood.covered)
  return (
    <>
      {showLogin ? <><Login onLogin={() => {}} /><ToastHost /></> : <AppShell session={session} currentProfile={currentProfile} />}
      {overlay}
    </>
  )
}
