/**
 * Which PIC's figures a request may see, for the screens that take a PIC filter.
 * Kept separate so the rules can be tested without a database.
 */

/** Matches no PIC: queries scoped to it come back empty. */
export const NO_PIC = '00000000-0000-0000-0000-000000000000';

type Role = 'admin' | 'sales_manager' | 'procurement' | 'operations' | undefined;

/**
 * Customer accounts list. Sales managers see only their own PIC, whatever they ask
 * for (PIC access grants don't cover customers). Admins and operations see every PIC
 * and may filter to one; 'personal' narrows them to their own.
 * Returns undefined for "every PIC", or null when a sales manager has no PIC at all.
 */
export const customerListPic = (role: Role, ownPic: string | null, requestedPic?: string, scope?: string): string | null | undefined => {
  if (role === 'sales_manager') return ownPic ?? null;
  if (requestedPic) return requestedPic;
  return scope === 'personal' ? (ownPic ?? undefined) : undefined;
};

/**
 * Dashboard and monthly report: admins see the whole organization (null); everyone
 * else sees their own PIC, and someone with no PIC sees nothing rather than everything.
 */
export const reportPic = (role: Role, ownPic: string | null): string | null =>
  role === 'admin' ? null : (ownPic ?? NO_PIC);
