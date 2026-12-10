import { useRef, useState, type FormEvent } from 'react';
import { api } from '../../lib/api';
import { toast } from '../../lib/notify';
import { Ic, I } from '../../components/ui/icons';
import { useAppSettings } from '../../hooks/useAppSettings';

type Role = 'admin' | 'sales_manager' | 'procurement' | 'operations';

const ROLE_OPTIONS: { value: Role; label: string; hint: string }[] = [
  { value: 'sales_manager', label: 'Sales manager', hint: 'Works their own prospects, warm leads, quotes and sales.' },
  { value: 'procurement', label: 'Procurement', hint: 'Validates inquiry tickets and manages stock.' },
  { value: 'operations', label: 'Operations', hint: 'Handles contracts, pickups and deliveries.' },
  { value: 'admin', label: 'Admin', hint: 'Sees every record, manages users and changes system settings.' },
];

/** Copies text, returning false if the browser refused (then the link is shown to copy by hand). */
export const copyText = async (text: string) => {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
};

/** Shows an invite link to hand over yourself, with a copy button. */
export const InviteLinkPanel = ({ email, link, reason }: { email: string; link: string; reason: string }) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    if (await copyText(link)) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } else {
      inputRef.current?.select();
      toast('Your browser blocked copying. The link is selected; press Ctrl+C or ⌘C.', 'info');
    }
  };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <p className="invite-text">{reason}</p>
      <p className="invite-text">Send this link to <strong>{email}</strong> by chat or your own email. It works once and expires after about a day; you can make a new one from Users.</p>
      <div className="invite-link">
        <input ref={inputRef} className="inp" readOnly value={link} aria-label="Invite link" onFocus={e => e.currentTarget.select()} />
        <button type="button" className="btn btn-secondary" onClick={copy}>{copied ? 'Copied' : 'Copy link'}</button>
      </div>
    </div>
  );
};

export const InviteUserDialog = ({ onClose, onInvited }: { onClose: () => void; onInvited: () => void }) => {
  const defaultRole = useAppSettings()?.signup?.default_role ?? 'sales_manager';
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<Role>(defaultRole);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // Set when Supabase couldn't send the email and the admin has to hand over the link.
  const [handover, setHandover] = useState<{ email: string; link: string } | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await api.post('/admin/invites', { email, fullName, role });
      const { emailSent, link } = res.data.data as { emailSent: boolean; link: string | null };
      onInvited();
      if (emailSent || !link) {
        toast(`Invite sent to ${email.trim().toLowerCase()}.`, 'success');
        onClose();
      } else {
        setHandover({ email: email.trim().toLowerCase(), link });
      }
    } catch (err: any) {
      setError(err.response?.data?.error?.message ?? err.message);
    } finally {
      setBusy(false);
    }
  };

  const roleHint = ROLE_OPTIONS.find(r => r.value === role)?.hint;

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="invite-title" onClick={busy ? undefined : onClose}>
      <div className="modal" style={{ width: 480 }} onClick={e => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title" id="invite-title">{handover ? 'Invite created' : 'Invite a user'}</h2>
          <button type="button" className="btn btn-ghost btn-sm btn-icon" aria-label="Close" onClick={onClose} disabled={busy}>
            <Ic n={I.x} size={14} />
          </button>
        </div>

        {handover ? (
          <>
            <div className="modal-body">
              <InviteLinkPanel
                email={handover.email} link={handover.link}
                reason="The account is ready, but Supabase could not send the invite email. This usually means no email service is connected to the project yet."
              />
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-primary btn-sm" onClick={onClose}>Done</button>
            </div>
          </>
        ) : (
          <form onSubmit={submit}>
            <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <p className="invite-text">They get an email with a link to set their own password. Their account and PIC are ready as soon as you send it.</p>
              <div>
                <label className="form-label" htmlFor="invite-email">Email</label>
                <input id="invite-email" className="inp" type="email" required autoFocus autoComplete="off" value={email} onChange={e => setEmail(e.target.value)} placeholder="name@company.com" />
              </div>
              <div>
                <label className="form-label" htmlFor="invite-name">Full name <span className="muted" style={{ fontWeight: 400 }}>(optional)</span></label>
                <input id="invite-name" className="inp" autoComplete="off" value={fullName} onChange={e => setFullName(e.target.value)} placeholder="Ken Santos" maxLength={80} />
                <div className="invite-hint">Names their PIC. Leave empty to use the part of the email before the @.</div>
              </div>
              <div>
                <label className="form-label" htmlFor="invite-role">Role</label>
                <select id="invite-role" className="sel" value={role} onChange={e => setRole(e.target.value as Role)} style={{ width: '100%' }}>
                  {ROLE_OPTIONS.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
                </select>
                <div className={`invite-hint${role === 'admin' ? ' warn' : ''}`}>{roleHint}</div>
              </div>
              {error && <div className="notice bad" role="alert" style={{ margin: 0 }}>{error}</div>}
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} disabled={busy}>Cancel</button>
              <button type="submit" className={`btn btn-sm ${role === 'admin' ? 'btn-danger' : 'btn-primary'}`} disabled={busy || !email.trim()}>
                {busy ? 'Sending…' : role === 'admin' ? 'Invite as admin' : 'Send invite'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};

export default InviteUserDialog;
