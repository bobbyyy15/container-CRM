import { useEffect, useState } from 'react'
import { supabase } from '../../config/supabase'
import { GOOGLE_AUTH_MESSAGE, saveGoogleConnection, type GoogleAuthMessage } from './googlePopup'

/**
 * /auth/callback, where Google sends the sign-in popup back.
 *
 * Supabase reads the tokens from the URL and stores the session (shared with the
 * main window, same origin). This page saves the Google refresh token for Gmail
 * sending, tells the window that opened it, and closes. Opened without a popup
 * (some phones open it as a tab), it continues into the app instead.
 */

/** Google or Supabase report a failure in the query string or the hash. */
const urlError = () => {
  const params = new URLSearchParams(window.location.search)
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''))
  return params.get('error_description') || hash.get('error_description') || params.get('error') || hash.get('error')
}

// React StrictMode runs effects twice in development; finish the sign-in once.
let started = false

const notifyOpener = (message: GoogleAuthMessage) => {
  try {
    window.opener?.postMessage(message, window.location.origin)
  } catch { /* opener gone or cross-origin: nothing to tell */ }
}

export default function AuthCallback() {
  const [failure, setFailure] = useState<string | null>(null)

  useEffect(() => {
    if (started) return
    started = true
    const finish = async () => {
      const err = urlError()
      if (err) {
        notifyOpener({ type: GOOGLE_AUTH_MESSAGE, ok: false, message: err.replace(/\+/g, ' ') })
        if (window.opener) window.close()
        else setFailure(err.replace(/\+/g, ' '))
        return
      }

      // getSession waits for Supabase to finish reading the tokens from the URL.
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) {
        const message = 'Google did not return a session.'
        notifyOpener({ type: GOOGLE_AUTH_MESSAGE, ok: false, message })
        if (window.opener) window.close()
        else setFailure(message)
        return
      }

      // The provider refresh token only arrives here, with the redirect.
      await saveGoogleConnection(session)

      notifyOpener({ type: GOOGLE_AUTH_MESSAGE, ok: true })
      // Close even without an opener: Google's opener policy can cut the link to
      // the app window, but a window opened by script may still close itself (and
      // the app picks the session up on its own). If it stays open, it was a real
      // tab: carry on into the app.
      window.close()
      window.setTimeout(() => window.location.replace('/'), 300)
    }
    void finish()
  }, [])

  return (
    <div style={{ position: 'fixed', inset: 0, display: 'grid', placeItems: 'center', background: 'var(--bg, #f8fafc)', fontFamily: 'var(--font)' }}>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, textAlign: 'center', padding: 24 }}>
        <img src="/brand/containercrm-horizontal.svg" alt="Container CRM" width={142} height={34} />
        {failure ? (
          <>
            <p style={{ margin: 0, fontSize: 14, color: 'var(--t2, #334155)' }}>Google sign-in didn't complete: {failure}</p>
            <a href="/" style={{ fontSize: 13, color: 'var(--brand, #315EF6)' }}>Back to sign in</a>
          </>
        ) : (
          <p style={{ margin: 0, fontSize: 13, color: 'var(--t3, #64748b)' }}>Finishing sign-in…</p>
        )}
      </div>
    </div>
  )
}
