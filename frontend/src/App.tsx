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

  // Fade out the startup screen (index.html) once there is something whole to
  // show: the login, or the workspace with its profile loaded so the sidebar and
  // role-based pages don't appear half-empty. A ceiling covers a hung request.
  const booted = !authChecking && (!session || isPasswordRecovery || currentProfile !== null)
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
      ready={currentProfile !== null}
      onCovered={() => setFlood(f => f && { ...f, covered: true })}
      onDone={() => setFlood(null)}
    />
  )

  // The startup screen in index.html covers this.
  if (authChecking) return null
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
