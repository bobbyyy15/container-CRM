import { api } from '../../lib/api'
import { askChoice } from '../../lib/notify'

type Match = { contact_id: string; contact_name: string | null; company_name: string | null; matched_on: 'phone' | 'email' } | null

const norm = (v?: string | null) => (v ?? '').trim().toLowerCase().replace(/\s+/g, ' ')
const short = (v: string, n = 24) => (v.length > n ? `${v.slice(0, n - 1)}…` : v)

/**
 * Before saving a new prospect / warm lead / inquiry: if the phone or email already
 * belongs to a contact on file, the database would attach the record to that contact
 * (and their company) instead of the name and company typed. Ask first.
 *
 * Resolves `{ newContact }` to send with the save, or null when the user cancelled.
 * No question when nothing matches, or when the name and company typed are that contact's.
 */
export const confirmContactMatch = async (typed: {
  phone?: string
  email?: string
  contactPerson?: string
  companyName?: string
}): Promise<{ newContact: boolean } | null> => {
  if (!typed.phone?.trim() && !typed.email?.trim()) return { newContact: false }
  let match: Match = null
  try {
    const res = await api.get('/leads/contact-match', { params: { phone: typed.phone || undefined, email: typed.email || undefined } })
    match = res.data.data
  } catch {
    // The lookup failing shouldn't block a save; the database still matches as before.
    return { newContact: false }
  }
  if (!match) return { newContact: false }

  const name = match.contact_name || 'an existing contact'
  const sameName = !typed.contactPerson?.trim() || norm(typed.contactPerson) === norm(match.contact_name)
  const sameCompany = !typed.companyName?.trim() || norm(typed.companyName) === norm(match.company_name)
  if (sameName && sameCompany) return { newContact: false }

  const where = match.company_name ? ` (${match.company_name})` : ''
  const choice = await askChoice({
    title: `This ${match.matched_on} already belongs to ${name}${where}`,
    message:
      `Add this to ${name}${where}, or save it as a new contact` +
      `${typed.contactPerson?.trim() ? ` named ${typed.contactPerson.trim()}` : ''}` +
      `${typed.companyName?.trim() ? ` at ${typed.companyName.trim()}` : ''}` +
      ` that shares the same ${match.matched_on}?`,
    confirmLabel: `Add to ${short(name)}`,
    altLabel: 'Save as a new contact',
  })
  if (choice === 'cancel') return null
  return { newContact: choice === 'alt' }
}
