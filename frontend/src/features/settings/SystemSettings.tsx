import { useState, useEffect, useCallback, useRef } from 'react'
import { api } from '../../lib/api'
import { Ic, I } from '../../components/ui/icons'
import type { Screen } from '../../app/types'
import type { GoogleConnectionStatus } from '../../app/types'
import { SectionShell, DocumentsSection, ReasonsSection, OutreachSection, NotificationsSection, ActivitySection } from './AppSettingsSections'

// A code can be used once; StrictMode's double effect must not send it twice.
let googleCompleteSent = false

const SECTIONS = [
  { id: 'set-int', label: 'Integrations' },
  { id: 'set-docs', label: 'Quotes and documents' },
  { id: 'set-reasons', label: 'Reason lists' },
  { id: 'set-outreach', label: 'Outreach email' },
  { id: 'set-notify', label: 'Notifications' },
  { id: 'set-activity', label: 'Admin activity' },
] as const

// onNav is still passed by the app shell; nothing on this page navigates now.
const SystemSettings = (_props: { onNav?: (s: Screen) => void }) => {
  const scrollRef = useRef<HTMLDivElement>(null)
  const [active, setActive] = useState<string>(SECTIONS[0].id)

  // Highlight the section being read: the last one whose top has passed the top third of the page.
  useEffect(() => {
    const root = scrollRef.current
    if (!root) return
    let frame = 0
    const update = () => {
      frame = 0
      const line = root.getBoundingClientRect().top + root.clientHeight / 3
      let current: string = SECTIONS[0].id
      for (const sec of SECTIONS) {
        const el = document.getElementById(`${sec.id}-sec`)
        if (el && el.getBoundingClientRect().top <= line) current = sec.id
      }
      if (root.scrollTop + root.clientHeight >= root.scrollHeight - 4) current = SECTIONS[SECTIONS.length - 1].id
      setActive(current)
    }
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(update) }
    root.addEventListener('scroll', onScroll, { passive: true })
    update()
    return () => { root.removeEventListener('scroll', onScroll); cancelAnimationFrame(frame) }
  }, [])

  const jump = (id: string) => {
    const el = document.getElementById(`${id}-sec`)
    if (!el) return
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    el.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' })
    setActive(id)
  }
  const [googleStatus, setGoogleStatus] = useState<GoogleConnectionStatus | null>(null)
  const [googleBusy, setGoogleBusy] = useState(false)
  const [googleError, setGoogleError] = useState('')
  const [callbackStatus, setCallbackStatus] = useState(() => new URLSearchParams(window.location.search).get('google_sync'))

  const loadGoogleStatus = useCallback(async () => {
    try {
      const response = await api.get('/auth/google/status')
      setGoogleStatus(response.data.data)
      setGoogleError('')
    } catch (error: any) {
      setGoogleError(error.response?.data?.error?.message || 'Unable to load the Gmail connection status.')
    }
  }, [])

  useEffect(() => {
    // Back from Google: the callback hands over a one-time code in the URL fragment, and
    // this signed-in page finishes the connection, so it lands on whoever is actually
    // signed in here (and only if they started it). Clear the URL first so the code
    // doesn't linger in history.
    const fragment = new URLSearchParams(window.location.hash.slice(1))
    const code = fragment.get('google_code')
    const state = fragment.get('google_state')
    if (callbackStatus) window.history.replaceState({}, document.title, window.location.pathname)
    if (callbackStatus === 'pending' && code && state && !googleCompleteSent) {
      googleCompleteSent = true
      setGoogleBusy(true)
      api.post('/auth/google/complete', { code, state })
        .then(() => setCallbackStatus('success'))
        .catch(error => {
          setCallbackStatus(null)
          setGoogleError(error.response?.data?.error?.message || 'Unable to finish connecting Google.')
        })
        .finally(() => { setGoogleBusy(false); loadGoogleStatus() })
      return
    }
    loadGoogleStatus()
  }, [callbackStatus, loadGoogleStatus])

  const connectGoogle = async () => {
    setGoogleBusy(true)
    setGoogleError('')
    try {
      const response = await api.get('/auth/google')
      window.location.assign(response.data.data.url)
    } catch (error: any) {
      setGoogleError(error.response?.data?.error?.message || 'Unable to start Google authorization.')
      setGoogleBusy(false)
    }
  }

  const disconnectGoogle = async () => {
    setGoogleBusy(true)
    setGoogleError('')
    try {
      await api.delete('/auth/google')
      await loadGoogleStatus()
    } catch (error: any) {
      setGoogleError(error.response?.data?.error?.message || 'Unable to disconnect the Google account.')
    } finally {
      setGoogleBusy(false)
    }
  }

  const integrations = [
    { name: 'Excel and CSV import', status: 'Available', tone: 'ok', desc: 'Upload a file or paste rows on Prospects and Stock.', icon: I.upload },
    // One-way export (backend export.service.ts), offered in every Export menu.
    // It writes with the Google account above, so its status follows that connection.
    googleStatus?.connected
      ? { name: 'Google Sheets export', status: 'Available', tone: 'ok', desc: 'Choose Google Sheet in any Export menu to copy that list or report into a new sheet. Edits made in the sheet do not come back to the CRM.', icon: I.sync }
      : { name: 'Google Sheets export', status: 'Needs Google', tone: 'off', desc: 'Connect a Google account above to export lists and reports to Google Sheets.', icon: I.sync },
    { name: 'RingCentral', status: 'Planned', tone: 'off', desc: 'Calling and SMS from the CRM are not built yet. Use the copy buttons on Outreach.', icon: I.phone },
  ]

  return (
  <div className="page-scroll" ref={scrollRef}>
    <div className="page-header">
      <div>
        <h1 className="page-title">System settings</h1>
        <div className="page-desc">Settings that apply to everyone using the CRM.</div>
      </div>
    </div>
    <div className="page-content sys-page">
      <nav className="sys-nav" aria-label="Settings sections">
        {SECTIONS.map(sec => (
          <button
            key={sec.id} type="button"
            className={`sys-nav-item${active === sec.id ? ' on' : ''}`}
            aria-current={active === sec.id ? 'true' : undefined}
            onClick={() => jump(sec.id)}
          >
            {sec.label}
          </button>
        ))}
      </nav>

      <div className="sys-main">
        <SectionShell id="set-int" title="Integrations" sub="Outside services the CRM can send to or read from.">
          {callbackStatus === 'success' && <div role="status" className="notice ok">Gmail connected.</div>}
          {callbackStatus === 'cancelled' && <div role="status" className="notice">Google authorization was cancelled.</div>}
          {googleError && <div role="alert" className="notice bad">{googleError}</div>}
          <div className="sys-list">
            <div className="sys-row">
              <span className="settings-icon"><Ic n={I.mail} size={15} /></span>
              <span className="sys-row-text">
                <span className="list-title">Gmail outreach</span>
                <span className="list-sub">
                  {!googleStatus
                    ? 'Checking connection…'
                    : !googleStatus.configured
                      ? 'Google sign-in is not configured on the server yet.'
                      : googleStatus.connected
                        ? `Connected as ${googleStatus.email}`
                        : 'Connect a Google account to send outreach email from the CRM.'}
                </span>
              </span>
              {googleStatus?.connected ? (
                <>
                  <span className="status ok">Connected</span>
                  <button type="button" className="btn btn-secondary btn-sm" disabled={googleBusy} onClick={disconnectGoogle}>Disconnect</button>
                </>
              ) : (
                <button type="button" className="btn btn-primary btn-sm" disabled={googleBusy || !googleStatus?.configured} onClick={connectGoogle}>
                  {googleBusy ? 'Connecting…' : 'Connect'}
                </button>
              )}
            </div>
            {integrations.map(row => (
              <div key={row.name} className="sys-row">
                <span className="settings-icon"><Ic n={row.icon} size={15} /></span>
                <span className="sys-row-text">
                  <span className="list-title">{row.name}</span>
                  <span className="list-sub">{row.desc}</span>
                </span>
                <span className={`status ${row.tone}`}>{row.status}</span>
              </div>
            ))}
          </div>
        </SectionShell>

        <DocumentsSection />
        <ReasonsSection />
        <OutreachSection />
        <NotificationsSection />
        <ActivitySection />
      </div>
    </div>
  </div>
  )
}

// ─── App ──────────────────────────────────────────────────────────────────────

export default SystemSettings
