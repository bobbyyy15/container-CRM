import React, { useState, useEffect, useCallback } from 'react'
import { api } from '../../lib/api'
import { toast, askConfirm, askReason } from '../../lib/notify'
import { Ic, I } from '../../components/ui/icons'
import Btn from '../../components/ui/Button'
import { Badge } from '../../components/ui/primitives'
import ExportMenu from '../../components/ui/ExportMenu'
import type { Screen, BadgeStatus } from '../../app/types'
import type { GoogleConnectionStatus, PicPerformanceRow } from '../../app/types'
import { useAnalytics } from '../../hooks/useAnalytics'

const SystemSettings = ({ onNav }: { onNav?: (s: Screen) => void }) => {
  const analytics = useAnalytics()
  const PIC_DATA: PicPerformanceRow[] = analytics?.charts?.PIC_DATA || []
  const [googleStatus, setGoogleStatus] = useState<GoogleConnectionStatus | null>(null)
  const [googleBusy, setGoogleBusy] = useState(false)
  const [googleError, setGoogleError] = useState('')
  const [callbackStatus] = useState(() => new URLSearchParams(window.location.search).get('google_sync'))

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
    loadGoogleStatus()
    if (callbackStatus) {
      window.history.replaceState({}, document.title, window.location.pathname)
    }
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

  return (
  <div className="page-scroll">
    <div className="page-header">
      <div>
        <h1 className="page-title">System settings</h1>
        <div className="page-desc">Integrations and team setup for the whole CRM.</div>
      </div>
    </div>
    <div className="page-content settings-page">
      <section className="settings-section" aria-labelledby="set-int">
        <div className="settings-head">
          <h2 id="set-int" className="chart-title">Integrations</h2>
        </div>
        {callbackStatus === 'success' && <div role="status" className="notice ok settings-notice">Gmail connected.</div>}
        {callbackStatus === 'cancelled' && <div role="status" className="notice settings-notice">Google authorization was cancelled.</div>}
        {googleError && <div role="alert" className="notice bad settings-notice">{googleError}</div>}

        <div className="settings-row">
          <span className="settings-icon"><Ic n={I.mail} size={15} /></span>
          <div className="settings-text">
            <div className="list-title">Gmail outreach</div>
            <div className="list-sub">
              {!googleStatus
                ? 'Checking connection…'
                : !googleStatus.configured
                  ? 'Google sign-in is not configured on the server yet.'
                  : googleStatus.connected
                    ? `Connected as ${googleStatus.email}`
                    : 'Connect a Google account to send outreach email from the CRM.'}
            </div>
          </div>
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
        {[
          { name: 'Excel and CSV import', status: 'Available', tone: 'ok', desc: 'Upload a file or paste rows on Prospects and Stock.', icon: I.upload },
          // One-way export (backend export.service.ts), offered in every Export menu.
          // It writes with the Google account above, so its status follows that connection.
          googleStatus?.connected
            ? { name: 'Google Sheets export', status: 'Available', tone: 'ok', desc: 'Choose Google Sheet in any Export menu to copy that list or report into a new sheet. Edits made in the sheet do not come back to the CRM.', icon: I.sync }
            : { name: 'Google Sheets export', status: 'Needs Google', tone: 'off', desc: 'Connect a Google account above to export lists and reports to Google Sheets.', icon: I.sync },
          { name: 'RingCentral', status: 'Planned', tone: 'off', desc: 'Calling and SMS from the CRM are not built yet. Use the copy buttons on Outreach.', icon: I.phone },
        ].map(row => (
          <div key={row.name} className="settings-row">
            <span className="settings-icon"><Ic n={row.icon} size={15} /></span>
            <div className="settings-text">
              <div className="list-title">{row.name}</div>
              <div className="list-sub">{row.desc}</div>
            </div>
            <span className={`status ${row.tone}`}>{row.status}</span>
          </div>
        ))}
      </section>

      <section className="settings-section" aria-labelledby="set-team">
        <div className="settings-head">
          <div>
            <h2 id="set-team" className="chart-title">Sales team</h2>
            <div className="chart-sub">Ranked by profit this month. Roles and PIC identities live on Users.</div>
          </div>
          <Btn variant="secondary" sm onClick={() => onNav?.('user-management')}>Manage users</Btn>
        </div>
        {PIC_DATA.map(p => (
          <div key={p.name} className="settings-row">
            <span className="avatar settings-avatar">{p.initials}</span>
            <div className="settings-text">
              <div className="list-title">{p.name}</div>
              <div className="list-sub">{p.sales} sales · ${Math.round(p.profit).toLocaleString()} profit this month</div>
            </div>
          </div>
        ))}
        {PIC_DATA.length === 0 && <div className="empty-line" style={{ padding: '14px 0' }}>No sales recorded yet this month.</div>}
      </section>
    </div>
  </div>
  )
}

// ─── App ──────────────────────────────────────────────────────────────────────

export default SystemSettings
