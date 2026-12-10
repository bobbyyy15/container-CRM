import type { ReactNode } from 'react';
import ContainerYard from './ContainerYard';
import '../../styles/auth.css';

// The frame shared by every signed-out screen (sign in, register, forgot password,
// set password): logo bar, the hero with the container yard, and the form card.

export const IconMail = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="2" y="4" width="20" height="16" rx="2" /><path d="m22 7-10 6L2 7" />
  </svg>
);
export const IconLock = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="11" width="18" height="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" />
  </svg>
);
export const IconUser = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" />
  </svg>
);
export const IconEye = ({ off }: { off?: boolean }) => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    {off ? (
      <><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 10 8 10 8a18.5 18.5 0 0 1-2.16 3.19M6.61 6.61A18.15 18.15 0 0 0 2 12s3 8 10 8a9.7 9.7 0 0 0 5.39-1.61" /><path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" /><path d="m2 2 20 20" /></>
    ) : (
      <><path d="M2 12s3-8 10-8 10 8 10 8-3 8-10 8-10-8-10-8Z" /><circle cx="12" cy="12" r="3" /></>
    )}
  </svg>
);
export const IconArrow = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M5 12h14M13 6l6 6-6 6" />
  </svg>
);
export const IconCheck = () => (
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="9" /><path d="m8.5 12 2.5 2.5 4.5-5" />
  </svg>
);
export const IconAlert = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="9" /><path d="M12 8v5M12 16.5v.01" />
  </svg>
);

const HERO_POINTS = [
  'Live container inventory',
  'One record per client',
  'Quotation to delivery in one flow',
  'Role-based access for each team',
];

export default function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="auth-page">
      <header className="auth-topbar">
        <div className="auth-brand">
          {/* Horizontal lockup from brand/logo-kit, the primary logo for the login screen. */}
          <img className="auth-lockup" src="/brand/containercrm-horizontal.svg" alt="Container CRM" width={142} height={34} />
          <img className="auth-lockup reversed" src="/brand/containercrm-horizontal-reversed.svg" alt="" aria-hidden="true" width={142} height={34} />
        </div>
      </header>

      <section className="auth-hero">
        <h1 className="auth-title">
          Every container,
          <em>clearly tracked.</em>
        </h1>
        <p className="auth-sub">
          Quotes, sales, stock, contracts and pickups in one place, from the
          first call to the container leaving the yard.
        </p>
        <div className="auth-points">
          {HERO_POINTS.map(point => (
            <div className="auth-point" key={point}>
              <IconCheck />
              {point}
            </div>
          ))}
        </div>

        <ContainerYard />
      </section>

      <section className="auth-panel">
        <div className="auth-card">{children}</div>
      </section>
    </div>
  );
}
