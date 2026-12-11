import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { supabase } from '../../config/supabase';
import { api } from '../../lib/api';
import { toast } from '../../lib/notify';
import { Ic, I } from '../../components/ui/icons';
import Avatar from '../../components/ui/Avatar';
import { loadMyProfile, patchMyProfile, useMyProfile } from '../../lib/myProfile';
import { setThemePref, useThemePref, type ThemePref } from '../../lib/theme';
import { formatRate, formatRateDate, setCurrencyPref, useMoney, type CurrencyPref } from '../../lib/money';
import { SaveBar } from './AppSettingsSections';
import PasswordSection from './PasswordSection';
import AvatarCropper from './AvatarCropper';
import type { Screen } from '../../app/types';
import { saveAccountPref } from '../../lib/accountPrefs';

// Sent once per page load; the server also remembers it on the account.
let settingsSeenSent = false;

const ACCEPTED = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_SOURCE_MB = 15;

const THEMES: { value: ThemePref; label: string; icon: string }[] = [
  { value: 'light', label: 'Light', icon: I.sun },
  { value: 'dark', label: 'Dark', icon: I.moon },
  { value: 'system', label: 'Match device', icon: I.monitor },
];

const CURRENCIES: { value: CurrencyPref; label: string }[] = [
  { value: 'usd', label: 'US dollars' },
  { value: 'php', label: 'Pesos' },
  { value: 'both', label: 'Both' },
];

/** Storage and database errors before migration 085 is applied read as gibberish; say what's missing. */
const pictureError = (err: any) => {
  const msg = String(err?.message ?? err ?? '');
  if (/bucket not found|avatar_path|schema cache|column/i.test(msg)) {
    return 'Profile pictures aren’t set up on the server yet. Ask your admin to apply the latest database update.';
  }
  return msg || 'The picture could not be saved.';
};

const ROLE_LABEL: Record<string, string> = {
  admin: 'Admin', sales_manager: 'Sales manager', procurement: 'Procurement', operations: 'Operations',
};

export const UserProfileSettings = ({ session, onNav, role, picName }: {
  session: any; onNav?: (s: Screen) => void; role?: string; picName?: string | null
}) => {
  const user = session?.user;
  const profile = useMyProfile();
  const [loadFailed, setLoadFailed] = useState(false);
  const [googleStatus, setGoogleStatus] = useState<{ configured: boolean; connected: boolean; email?: string } | null>(null);

  // Profile form: a draft against the saved values, saved with the save bar.
  const saved = { full_name: profile?.full_name ?? '', phone: profile?.phone ?? '' };
  const [draft, setDraft] = useState(saved);
  const [saving, setSaving] = useState(false);
  const [nameError, setNameError] = useState('');
  const dirty = !!profile && (draft.full_name !== saved.full_name || draft.phone !== saved.phone);

  // Picture
  const fileRef = useRef<HTMLInputElement>(null);
  const [cropFile, setCropFile] = useState<File | null>(null);
  const [pictureBusy, setPictureBusy] = useState(false);

  const theme = useThemePref();
  const money = useMoney();
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    if (!user?.id) return;
    loadMyProfile(user.id).catch(() => setLoadFailed(true));
    api.get('/auth/google/status').then(res => setGoogleStatus(res.data.data)).catch(() => {});
  }, [user?.id]);

  // Opening this page ends the "finish setting up your account" reminders.
  useEffect(() => {
    if (!user?.id || settingsSeenSent) return;
    settingsSeenSent = true;
    api.post('/notifications/account-setup/seen').catch(() => { settingsSeenSent = false; });
  }, [user?.id]);

  // Re-seed the draft when the saved profile arrives or changes elsewhere.
  useEffect(() => { setDraft(saved); setNameError(''); }, [profile?.full_name, profile?.phone]); // eslint-disable-line react-hooks/exhaustive-deps

  const saveProfile = async () => {
    if (!profile) return;
    const full_name = draft.full_name.trim().replace(/\s+/g, ' ');
    const phone = draft.phone.trim();
    if (!full_name) { setNameError('Enter your name. It appears on quotes and contracts.'); return; }
    setSaving(true);
    const patch: Record<string, string | null> = { full_name };
    // Only send phone when it changed, so saving a name still works before migration 085.
    if (phone !== saved.phone) patch.phone = phone || null;
    const { error } = await supabase.from('profiles').update(patch).eq('id', profile.id);
    setSaving(false);
    if (error) {
      toast(/phone|column|schema cache/i.test(error.message)
        ? 'Phone numbers aren’t set up on the server yet. Ask your admin to apply the latest database update.'
        : `Couldn’t save your profile: ${error.message}`, 'error');
      return;
    }
    patchMyProfile({ full_name, phone: phone || null });
    // The top bar falls back to the auth account's name, so keep it in step.
    saveAccountPref({ full_name });
    toast('Profile saved.', 'success');
  };

  const pickFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!ACCEPTED.includes(file.type)) { toast('Choose a JPG, PNG or WebP image.', 'error'); return; }
    if (file.size > MAX_SOURCE_MB * 1024 * 1024) { toast(`That image is over ${MAX_SOURCE_MB} MB. Choose a smaller one.`, 'error'); return; }
    setCropFile(file);
  };

  const uploadPicture = async (blob: Blob) => {
    if (!profile) return;
    setPictureBusy(true);
    const ext = blob.type === 'image/png' ? 'png' : blob.type === 'image/jpeg' ? 'jpg' : 'webp';
    const path = `${profile.id}/${Date.now()}.${ext}`;
    const previous = profile.avatar_path;
    try {
      const { error: upErr } = await supabase.storage.from('avatars').upload(path, blob, { contentType: blob.type, cacheControl: '31536000' });
      if (upErr) throw upErr;
      const { error: dbErr } = await supabase.from('profiles').update({ avatar_path: path }).eq('id', profile.id);
      if (dbErr) {
        supabase.storage.from('avatars').remove([path]).catch(() => {});
        throw dbErr;
      }
      patchMyProfile({ avatar_path: path });
      if (previous) supabase.storage.from('avatars').remove([previous]).catch(() => {});
      setCropFile(null);
      toast('Picture updated.', 'success');
    } catch (err) {
      toast(pictureError(err), 'error');
    } finally {
      setPictureBusy(false);
    }
  };

  const removePicture = async () => {
    if (!profile?.avatar_path) return;
    setPictureBusy(true);
    const previous = profile.avatar_path;
    const { error } = await supabase.from('profiles').update({ avatar_path: null }).eq('id', profile.id);
    setPictureBusy(false);
    if (error) { toast(pictureError(error), 'error'); return; }
    patchMyProfile({ avatar_path: null });
    supabase.storage.from('avatars').remove([previous]).catch(() => {});
    toast('Picture removed.', 'success');
  };

  const chooseCurrency = (value: CurrencyPref) => {
    setCurrencyPref(value);
    saveAccountPref({ currency: value });
  };

  const chooseTheme = (value: ThemePref) => {
    setThemePref(value);
    saveAccountPref({ theme: value });
  };

  const signOutOthers = async () => {
    setSigningOut(true);
    const { error } = await supabase.auth.signOut({ scope: 'others' });
    setSigningOut(false);
    if (error) toast(`Couldn’t sign out other devices: ${error.message}`, 'error');
    else toast('Signed out everywhere else. This device stays signed in.', 'success');
  };

  if (!profile) {
    return loadFailed
      ? <div className="page-scroll"><div className="page-content"><div role="alert" className="notice bad">Your profile couldn’t be loaded. Refresh the page to try again.</div></div></div>
      : <div className="loading-row"><span className="spinner" />Loading your account…</div>;
  }

  const savedName = profile.full_name || profile.username || profile.email || 'You';

  return (
    <div className="page-scroll acct">
      <h1 className="sr-only">Account settings</h1>

      <header className="acct-id">
        <Avatar path={profile.avatar_path} name={savedName} fallback={profile.email} size={96} className="acct-avatar" />
        <div className="acct-id-text">
          <p className="acct-name">
            <span className="acct-name-text">{savedName}</span>
            {role && <span className="acct-role">{ROLE_LABEL[role] ?? role}</span>}
          </p>
          <ul className="acct-facts" aria-label="Account details">
            <li>{user?.email}</li>
            {profile.username && <li>@{profile.username}</li>}
            {picName && <li>PIC: {picName}</li>}
          </ul>
        </div>
        <div className="acct-id-actions">
          {profile.avatar_path && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={removePicture} disabled={pictureBusy}>Remove</button>
          )}
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => fileRef.current?.click()} disabled={pictureBusy}>
            <Ic n={I.upload} size={13} />
            {profile.avatar_path ? 'Change picture' : 'Add a picture'}
          </button>
          <input ref={fileRef} type="file" accept={ACCEPTED.join(',')} hidden onChange={pickFile} aria-label="Choose a profile picture" />
        </div>
      </header>

      <div className="acct-body">
        <section className="acct-sec" aria-labelledby="acct-profile">
          <div className="acct-sec-head">
            <h2 id="acct-profile" className="sys-section-title">Profile</h2>
            <p className="sys-section-sub">How you appear to teammates and on documents. Your picture shows in the top bar and on the Users page.</p>
          </div>
          <div className="acct-rows">
            <div className="acct-row">
              <label className="acct-k" htmlFor="acct-name">Full name</label>
              <span className="acct-v">
                <input
                  id="acct-name" className="inp" autoComplete="name" maxLength={120}
                  value={draft.full_name}
                  aria-invalid={nameError ? true : undefined}
                  aria-describedby={nameError ? 'acct-name-err' : 'acct-name-hint'}
                  onChange={e => { setDraft({ ...draft, full_name: e.target.value }); setNameError(''); }}
                />
                {nameError && <span className="acct-error" id="acct-name-err" role="alert">{nameError}</span>}
              </span>
              <span className="acct-a acct-note" id="acct-name-hint">On quotes and contracts</span>
            </div>
            <div className="acct-row">
              <label className="acct-k" htmlFor="acct-phone">Phone</label>
              <span className="acct-v">
                <input
                  id="acct-phone" className="inp" type="tel" autoComplete="tel" inputMode="tel" maxLength={32}
                  placeholder="+1 555 010 0000"
                  value={draft.phone}
                  aria-describedby="acct-phone-hint"
                  onChange={e => setDraft({ ...draft, phone: e.target.value })}
                />
              </span>
              <span className="acct-a acct-note" id="acct-phone-hint">Optional</span>
            </div>
            <SaveBar dirty={dirty} saving={saving} onSave={saveProfile} onReset={() => { setDraft(saved); setNameError(''); }} />
          </div>
        </section>

        <section className="acct-sec" aria-labelledby="acct-signin">
          <div className="acct-sec-head">
            <h2 id="acct-signin" className="sys-section-title">Sign-in</h2>
            <p className="sys-section-sub">Your email and username are set by an admin. Ask them if either needs to change.</p>
          </div>
          <div className="acct-rows">
            <div className="acct-row">
              <span className="acct-k">Email</span>
              <span className="acct-v sys-clip">{user?.email ?? '—'}</span>
              <span className="acct-a" />
            </div>
            <div className="acct-row">
              <span className="acct-k">Username</span>
              <span className="acct-v sys-clip">{profile.username ?? <span className="acct-quiet">None set</span>}</span>
              <span className="acct-a acct-note">{profile.username ? 'Works in place of your email' : ''}</span>
            </div>
            <PasswordSection user={user} />
            <div className="acct-row">
              <span className="acct-k">Other devices</span>
              <span className="acct-v acct-quiet">Signed in on a shared or lost computer? Sign out everywhere except this device.</span>
              <span className="acct-a">
                <button type="button" className="btn btn-secondary btn-sm" onClick={signOutOthers} disabled={signingOut}>
                  {signingOut ? 'Signing out…' : 'Sign out others'}
                </button>
              </span>
            </div>
          </div>
        </section>

        <section className="acct-sec" aria-labelledby="acct-appearance">
          <div className="acct-sec-head">
            <h2 id="acct-appearance" className="sys-section-title">Appearance</h2>
            <p className="sys-section-sub">Saved to your account, so it follows you to other devices.</p>
          </div>
          <div className="acct-rows">
            <div className="acct-row">
              <span className="acct-k" id="acct-theme-label">Theme</span>
              <span className="acct-v">
                <span className="segmented acct-theme" role="group" aria-labelledby="acct-theme-label">
                  {THEMES.map(t => (
                    <button key={t.value} type="button" aria-pressed={theme === t.value} onClick={() => chooseTheme(t.value)}>
                      <Ic n={t.icon} size={13} />
                      {t.label}
                    </button>
                  ))}
                </span>
              </span>
              <span className="acct-a" />
            </div>
            <div className="acct-row">
              <span className="acct-k" id="acct-currency-label">Amounts</span>
              <span className="acct-v">
                <span className="segmented acct-theme" role="group" aria-labelledby="acct-currency-label" aria-describedby="acct-currency-rate">
                  {CURRENCIES.map(c => (
                    <button key={c.value} type="button" aria-pressed={money.pref === c.value} onClick={() => chooseCurrency(c.value)}>
                      {c.label}
                    </button>
                  ))}
                </span>
                <span className="acct-quiet" id="acct-currency-rate">
                  {money.rate
                    ? `${formatRate(money.rate)} · ${money.rate.source}, ${formatRateDate(money.rate)}. Updated daily. Prices are entered and exported in US dollars.`
                    : 'Amounts are stored in US dollars. The peso rate isn’t available right now.'}
                </span>
              </span>
              <span className="acct-a" />
            </div>
          </div>
        </section>

        <section className="acct-sec" aria-labelledby="acct-gmail">
          <div className="acct-sec-head">
            <h2 id="acct-gmail" className="sys-section-title">Outreach email</h2>
            <p className="sys-section-sub">The Google account the CRM sends your outreach email from.</p>
          </div>
          <div className="acct-rows">
            <div className="acct-row">
              <span className="acct-k">Gmail</span>
              <span className="acct-v">
                {!googleStatus
                  ? <span className="acct-quiet">Checking connection…</span>
                  : !googleStatus.configured
                    ? <span className="acct-quiet">Gmail sending isn’t configured on the server yet.</span>
                    : googleStatus.connected
                      ? <span className="sys-clip">Sending as {googleStatus.email}</span>
                      : <span className="acct-quiet">Not connected. Outreach email can’t be sent until a Google account is connected.</span>}
              </span>
              <span className="acct-a">
                {googleStatus?.configured && (
                  <span className={`status ${googleStatus.connected ? 'ok' : 'off'}`}>{googleStatus.connected ? 'Connected' : 'Not connected'}</span>
                )}
                {onNav && (
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => onNav('system-settings')}>
                    Manage
                    <Ic n={I.arrowRight} size={13} />
                  </button>
                )}
              </span>
            </div>
          </div>
        </section>
      </div>

      {cropFile && (
        <AvatarCropper file={cropFile} busy={pictureBusy} onCancel={() => setCropFile(null)} onDone={uploadPicture} />
      )}
    </div>
  );
};
