import type { Session } from '@supabase/supabase-js'
import { supabase } from '../../config/supabase'
import { api } from '../../lib/api'

/**
 * Google sign-in in a popup window, the way most apps do it, instead of sending
 * the whole page away to Google and back.
 *
 * 1. The popup is opened synchronously from the click (so browsers don't block
 *    it) on a blank page, then pointed at the Google URL Supabase builds.
 * 2. Google returns to /auth/callback inside the popup (AuthCallback.tsx), which
 *    lets Supabase store the session, tells this window, and closes itself.
 * 3. This window resolves with 'signed-in' once it has the session.
 *
 * If the popup is blocked, it falls back to the full-page redirect and marks the
 * trip in sessionStorage so the sign-in transition still plays on return.
 */

export const GOOGLE_AUTH_MESSAGE = 'crm-google-auth'
export const GOOGLE_POPUP_NAME = 'crm-google-auth'
/** Set before a full-page Google redirect; read once when the app loads again. */
export const GOOGLE_REDIRECT_FLAG = 'crm-google-redirect'

export type GoogleAuthMessage = { type: typeof GOOGLE_AUTH_MESSAGE; ok: boolean; message?: string; cancelled?: boolean }
export type GooglePopupResult =
  | { status: 'signed-in' }
  | { status: 'cancelled' }
  | { status: 'redirecting' }
  | { status: 'error'; message: string }

/**
 * Save the Google refresh token so the CRM can send Gmail as this user. It only
 * arrives with the sign-in redirect, so call this right after a Google sign-in,
 * not on every load. A failure is logged and never blocks sign-in.
 */
export const saveGoogleConnection = async (session: Session | null) => {
  if (!session?.provider_refresh_token) return
  await api.post('/auth/google/sync-provider', { refresh_token: session.provider_refresh_token })
    .catch(e => console.warn('Google connection was not saved:', e.response?.data?.error?.message ?? e.message))
}

const OAUTH_OPTIONS = {
  scopes: 'https://www.googleapis.com/auth/gmail.send https://www.googleapis.com/auth/userinfo.email',
  queryParams: { access_type: 'offline', prompt: 'consent' },
}

const popupFeatures = () => {
  const w = 500, h = 640
  const left = Math.round(window.screenX + (window.outerWidth - w) / 2)
  const top = Math.round(window.screenY + (window.outerHeight - h) / 2.5)
  return `popup=yes,width=${w},height=${h},left=${left},top=${top}`
}

/** Full-page fallback: the old behaviour, used only when the popup is blocked. */
const redirectToGoogle = async (): Promise<GooglePopupResult> => {
  sessionStorage.setItem(GOOGLE_REDIRECT_FLAG, '1')
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { ...OAUTH_OPTIONS, redirectTo: window.location.origin },
  })
  if (error) {
    sessionStorage.removeItem(GOOGLE_REDIRECT_FLAG)
    return { status: 'error', message: error.message }
  }
  return { status: 'redirecting' }
}

/** Must be called directly from a click handler, before any await. */
export const signInWithGooglePopup = (): Promise<GooglePopupResult> => {
  const popup = window.open('', GOOGLE_POPUP_NAME, popupFeatures())
  if (!popup) return redirectToGoogle()

  return new Promise<GooglePopupResult>(resolve => {
    let settled = false
    let reachedGoogle = false
    let closedTimer = 0
    const finish = (result: GooglePopupResult) => {
      if (settled) return
      settled = true
      window.removeEventListener('message', onMessage)
      window.clearInterval(closedTimer)
      authSub.unsubscribe()
      // Never close a popup that got as far as signing in: it is still saving the
      // Google connection, and closing it aborts that request. It closes itself.
      // Only the blank popup of a sign-in that never started is closed here.
      if (result.status === 'error' && !reachedGoogle && !popup.closed) popup.close()
      resolve(result)
    }

    // The callback page posts here when it's done.
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return
      const data = event.data as GoogleAuthMessage
      if (!data || data.type !== GOOGLE_AUTH_MESSAGE) return
      finish(data.ok ? { status: 'signed-in' }
        : data.cancelled ? { status: 'cancelled' }
        : { status: 'error', message: data.message || "Google sign-in didn't finish. Try again." })
    }
    window.addEventListener('message', onMessage)

    // Backup signal: Supabase also syncs a new session between same-origin windows.
    const { data: { subscription: authSub } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_IN' && session) finish({ status: 'signed-in' })
    })

    // The user closed the popup without finishing. Check for a session first, in
    // case the popup closed itself before its message arrived. (If Google's opener
    // policy ever cuts this handle, `closed` reads true early; that only resets the
    // button, since App's own auth listener still catches the sign-in.)
    closedTimer = window.setInterval(async () => {
      if (!popup.closed || settled) return
      window.clearInterval(closedTimer)
      const { data } = await supabase.auth.getSession()
      finish(data.session ? { status: 'signed-in' } : { status: 'cancelled' })
    }, 400)

    supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { ...OAUTH_OPTIONS, redirectTo: `${window.location.origin}/auth/callback`, skipBrowserRedirect: true },
    }).then(({ data, error }) => {
      if (error || !data?.url) {
        finish({ status: 'error', message: error?.message || 'Could not start Google sign-in.' })
        return
      }
      reachedGoogle = true
      popup.location.href = data.url
    })
  })
}
