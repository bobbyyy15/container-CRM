import { supabase } from '../../config/supabase'

/**
 * Shown to a signed-in account that is inactive: a new sign-up waiting for an admin
 * to approve it (System settings → Sign-up), or an account an admin deactivated.
 */
const PendingApproval = ({ email }: { email?: string }) => (
  <div style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24, background: 'var(--bg)' }}>
    <div className="modal" role="status" style={{ width: 420, position: 'static', animation: 'none' }}>
      <div className="modal-header">
        <h1 className="modal-title">Waiting for approval</h1>
      </div>
      <div className="modal-body">
        <p style={{ fontSize: 14, color: 'var(--t2)', lineHeight: 1.55, margin: 0 }}>
          {email ? <>Your account <strong style={{ color: 'var(--t1)' }}>{email}</strong> is </> : 'Your account is '}
          not active yet. An admin needs to approve it on the Users page before you can use the CRM.
          If it was active before, an admin may have deactivated it.
        </p>
      </div>
      <div className="modal-footer">
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => window.location.reload()}>Check again</button>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => supabase.auth.signOut()}>Sign out</button>
      </div>
    </div>
  </div>
)

export default PendingApproval
