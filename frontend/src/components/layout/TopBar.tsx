import React, { useState, useEffect, useRef } from 'react'
import { api } from '../../lib/api'
import { supabase } from '../../config/supabase'
import { useRealtimeStatus } from '../../lib/realtime'
import { Ic, I } from '../ui/icons'
import { useNotifications } from '../../hooks/useNotifications'
import type { Screen } from '../../app/types'
import { SCREEN_LABELS, groupOf } from '../../app/navigation'

const NOTIFICATION_STYLE: Record<string, { icon: string; color: string }> = {
  inquiry_pending_validation: { icon: I.inquiry, color: 'var(--amber)' },
  inquiry_approved: { icon: I.check, color: 'var(--green)' },
  inquiry_rejected: { icon: I.x, color: 'var(--red)' },
  alternative_accepted: { icon: I.check, color: 'var(--green)' },
  sale_recorded: { icon: I.sales, color: 'var(--green)' },
  contract_created: { icon: I.contract, color: 'var(--brand)' },
  contract_updated: { icon: I.contract, color: 'var(--brand)' },
  pickup_completed: { icon: I.pickup, color: 'var(--green)' },
  password_suggested: { icon: I.key, color: 'var(--brand)' },
}

/** Notifications that open a set screen by their type, whatever record they mention. */
const NOTIFICATION_TARGET: Record<string, Screen> = {
  password_suggested: 'profile-settings',
}

/** Where any other notification leads, by what it is about and who is reading it. */
const notificationScreen = (entityType: string | null | undefined, role?: string): Screen | null => {
  switch (entityType) {
    case 'inquiry':   return role === 'procurement' ? 'inquiry-validation' : 'inquiries'
    case 'quotation': return 'quotations'
    case 'sale':      return role === 'operations' ? 'masterpay' : 'sales-tracker'
    case 'contract':  return role === 'operations' ? 'pickups' : 'contracts'
    default:          return null
  }
}

const ROLE_LABEL: Record<string, string> = { admin: 'Admin', sales_manager: 'Sales manager', procurement: 'Procurement', operations: 'Operations' }

const TopBar = ({ isDark, onToggleDark, session, onNav, role, screen, onMenu }: { isDark: boolean; onToggleDark: () => void; session: any; onNav: (s: Screen) => void; role?: string; screen: Screen; onMenu: () => void }) => {
  const searchRef = useRef<HTMLInputElement>(null)
  // ⌘K / Ctrl+K focuses global search from anywhere.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); searchRef.current?.focus() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  const [showAccountMenu, setShowAccountMenu] = useState(false)
  const [showNotifs, setShowNotifs] = useState(false)
  const realtimeStatus = useRealtimeStatus()
  const syncText = realtimeStatus === 'connected' ? 'Live' : realtimeStatus === 'connecting' ? 'Connecting…' : 'Offline'
  const userName = session?.user?.user_metadata?.full_name || session?.user?.email?.split('@')[0] || 'User'
  const initials = userName.substring(0, 2).toUpperCase()
  
  const { notifications, unread, refresh } = useNotifications()
  const timeAgo = (iso: string) => {
    const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60000)
    if (mins < 1) return 'just now'
    if (mins < 60) return `${mins}m ago`
    const hrs = Math.floor(mins / 60)
    if (hrs < 24) return `${hrs}h ago`
    return `${Math.floor(hrs / 24)}d ago`
  }
  const markRead = (id: string) => api.patch(`/notifications/${id}/read`).then(refresh).catch(console.error)
  const markAllRead = () => api.patch('/notifications/read-all').then(refresh).catch(console.error)

  // Global search: hits the same search-capable endpoints the individual list screens
  // already use, and jumps to the right screen on click. It doesn't deep-link to the
  // exact record (that screen's own search box isn't pre-filled), only to the section --
  // still a real result, just not a full jump-to-record.
  const [gsQuery, setGsQuery] = useState('')
  const [gsResults, setGsResults] = useState<{ label: string; sub: string; screen: Screen }[]>([])
  const [gsOpen, setGsOpen] = useState(false)
  const [gsLoading, setGsLoading] = useState(false)
  useEffect(() => {
    const term = gsQuery.trim()
    if (term.length < 2) { setGsResults([]); return }
    setGsLoading(true)
    // Clearing the timeout alone did not cancel requests already in flight, so a slow
    // response for "abc" could resolve after "abcd" and overwrite the newer results --
    // and its setGsLoading(false) cleared the spinner while the newer batch was still
    // running. Abort the previous batch and ignore anything that still resolves.
    const controller = new AbortController()
    let cancelled = false
    const handle = setTimeout(() => {
      const opts = (search: string) => ({ params: { search, limit: 5 }, signal: controller.signal })
      Promise.all([
        api.get('/leads/prospects', opts(term)).catch(() => ({ data: { data: [] } })),
        api.get('/leads/warm-leads', opts(term)).catch(() => ({ data: { data: [] } })),
        api.get('/leads/inquiries', opts(term)).catch(() => ({ data: { data: [] } })),
        api.get('/customers', opts(term)).catch(() => ({ data: { data: [] } })),
      ]).then(([prospects, warmLeads, inquiries, customers]) => {
        if (cancelled) return
        const rows: { label: string; sub: string; screen: Screen }[] = [
          ...(prospects.data.data || []).map((r: any) => ({ label: r.companies?.name || r.contacts?.first_name || 'Prospect', sub: 'Prospect Client', screen: 'prospects' as Screen })),
          ...(warmLeads.data.data || []).map((r: any) => ({ label: r.companies?.name || r.contacts?.first_name || 'Warm Lead', sub: 'Warm Lead', screen: 'warm-leads' as Screen })),
          ...(inquiries.data.data || []).map((r: any) => ({ label: r.companies?.name || 'Inquiry', sub: `Inquiry — ${r.status || ''}`, screen: 'inquiries' as Screen })),
          ...(customers.data.data || []).map((r: any) => ({ label: r.company_name || 'Customer', sub: 'Customer Account', screen: 'customers' as Screen })),
        ]
        setGsResults(rows)
        setGsLoading(false)
      }).catch(() => { if (!cancelled) setGsLoading(false) })
    }, 300)
    return () => { cancelled = true; controller.abort(); clearTimeout(handle) }
  }, [gsQuery])

  return (
    <header className="topbar">
      <button type="button" className="tb-btn menu-btn" onClick={onMenu} aria-label="Open navigation"><Ic n={I.menu} size={16} /></button>
      <nav className="crumbs" aria-label="Breadcrumb">
        {groupOf(screen) && <><span>{groupOf(screen) === 'Administration' ? 'Admin' : groupOf(screen)}</span><span className="sep" aria-hidden="true">/</span></>}
        <b aria-current="page">{SCREEN_LABELS[screen]}</b>
      </nav>
      <div className="search-wrap">
        <Ic n={I.search} size={14} className="search-icon" />
        <kbd>⌘K</kbd>
        <input
          ref={searchRef}
          aria-label="Search all records"
          placeholder="Search companies, contacts…"
          value={gsQuery}
          onChange={e => { setGsQuery(e.target.value); setGsOpen(true) }}
          onFocus={() => setGsOpen(true)}
          onBlur={() => setTimeout(() => setGsOpen(false), 150)}
        />
        {gsOpen && gsQuery.trim().length >= 2 && (
          <div className="menu instant" style={{ top: '100%', left: 0, right: 0, marginTop: 6, maxHeight: 320, overflowY: 'auto' }}>
            {gsLoading ? (
              <div style={{ padding: 14, fontSize: 13, color: 'var(--t3)' }}>Searching…</div>
            ) : gsResults.length === 0 ? (
              <div style={{ padding: 14, fontSize: 13, color: 'var(--t3)' }}>No matches for "{gsQuery}".</div>
            ) : (
              gsResults.map((r, i) => (
                <button
                  type="button"
                  key={i}
                  className="menu-row"
                  onMouseDown={e => e.preventDefault()}
                  onClick={() => { onNav(r.screen); setGsOpen(false); setGsQuery('') }}
                >
                  <span style={{ fontWeight: 500, color: 'var(--t1)' }}>{r.label}</span>
                  <small style={{ color: 'var(--t4)' }}>{r.sub}</small>
                </button>
              ))
            )}
          </div>
        )}
      </div>

      <div className="topbar-right">
        <div className="sync-pill" data-status={realtimeStatus} title="Realtime connection status">
          <span className="sync-dot" />
          {syncText}
        </div>

        <button className="tb-btn" onClick={onToggleDark} title={isDark ? 'Light mode' : 'Dark mode'} aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}>
          <Ic n={isDark ? I.sun : I.moon} size={16} />
        </button>

        <div style={{ position: 'relative' }}>
          {showNotifs && (
            <>
              <div style={{ position: 'fixed', inset: 0, zIndex: 99 }} onClick={() => setShowNotifs(false)} />
              <div className="menu" style={{ top: 'calc(100% + 8px)', right: -50, width: 340, overflow: 'hidden', transformOrigin: 'calc(100% - 67px) top' }}>
                <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border-s)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--t1)' }}>Notifications</div>
                  {unread > 0 && <button type="button" className="btn btn-ghost btn-xs" onClick={markAllRead}>Mark all as read</button>}
                </div>

                <div style={{ maxHeight: 300, overflowY: 'auto' }}>
                  {notifications.length === 0 ? (
                    <div style={{ padding: '32px 16px', textAlign: 'center', color: 'var(--t3)', fontSize: 12.5 }}>
                      <Ic n={I.bell} size={24} style={{ opacity: 0.3, margin: '0 auto 8px', display: 'block' }} />
                      <div>You have no new notifications.</div>
                    </div>
                  ) : (
                    notifications.map(n => {
                      const style = NOTIFICATION_STYLE[n.type] || { icon: I.bell, color: 'var(--brand)' }
                      return (
                        <button type="button" key={n.id} className={`menu-row notif${n.read ? '' : ' unread'}`} onClick={() => {
                          if (!n.read) markRead(n.id)
                          const screen = NOTIFICATION_TARGET[n.type] ?? notificationScreen(n.entity_type, role)
                          if (screen) { onNav(screen); setShowNotifs(false) }
                        }}>
                          <div style={{ width: 30, height: 30, borderRadius: 8, background: 'var(--s3)', color: style.color, display: 'grid', placeItems: 'center', flexShrink: 0 }}>
                            <Ic n={style.icon} size={14} />
                          </div>
                          <div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 2, gap: 8 }}>
                              <div style={{ fontSize: 13, fontWeight: !n.read ? 600 : 500, color: 'var(--t1)' }}>{n.title}</div>
                              <div style={{ fontSize: 12, color: 'var(--t4)', whiteSpace: 'nowrap' }}>{timeAgo(n.created_at)}</div>
                            </div>
                            <div style={{ fontSize: 12.5, color: 'var(--t3)', lineHeight: 1.45, whiteSpace: 'pre-line' }}>{n.message}</div>
                          </div>
                        </button>
                      )
                    })
                  )}
                </div>
              </div>
            </>
          )}
          <button className="tb-btn" onClick={() => setShowNotifs(!showNotifs)} title="Notifications" aria-label="Notifications">
            <Ic n={I.bell} size={17} />
            {unread > 0 && <span className="notif-dot" />}
          </button>
        </div>

        <div style={{ position: 'relative' }}>
          {showAccountMenu && (
            <>
              <div style={{ position: 'fixed', inset: 0, zIndex: 99 }} onClick={() => setShowAccountMenu(false)} />
              <div className="menu" role="menu" style={{ top: 'calc(100% + 8px)', right: 0, width: 230, padding: '6px 0' }}>
                <div style={{ padding: '8px 16px', borderBottom: '1px solid var(--border-s)', marginBottom: 4 }}>
                  <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--t1)' }}>{userName}</div>
                  <div style={{ fontSize: 11, color: 'var(--t3)' }}>{session?.user?.email}</div>
                </div>
                
                <div style={{ padding: 4 }}>
                  <button type="button" role="menuitem" className="menu-row" onClick={() => { onNav('profile-settings'); setShowAccountMenu(false) }}>
                    <Ic n={I.customer} size={14} style={{ color: 'var(--t3)' }} />
                    My profile
                  </button>
                  <button type="button" role="menuitem" className="menu-row" onClick={() => { onNav('system-settings'); setShowAccountMenu(false) }}>
                    <Ic n={I.config} size={14} style={{ color: 'var(--t3)' }} />
                    System settings
                  </button>
                  <button type="button" role="menuitem" className="menu-row danger" onClick={() => supabase.auth.signOut()}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path><polyline points="16 17 21 12 16 7"></polyline><line x1="21" y1="12" x2="9" y2="12"></line></svg>
                    Log out
                  </button>
                </div>
              </div>
            </>
          )}
          <button type="button" className="avatar-btn" onClick={() => setShowAccountMenu(!showAccountMenu)} aria-haspopup="menu" aria-expanded={showAccountMenu} aria-label={`Account: ${userName}`}>
            <span className="avatar">{initials}</span>
            <span className="avatar-name">
              <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--t1)', lineHeight: 1.2 }}>{userName}</span>
              <span style={{ fontSize: 12, color: 'var(--t4)', lineHeight: 1.3 }}>{role ? ROLE_LABEL[role] ?? role : '\u00a0'}</span>
            </span>
            <Ic n={I.chevDown} size={12} style={{ color: 'var(--t4)' }} />
          </button>
        </div>
      </div>
    </header>
  )
}


export default TopBar
