import type { OutreachTemplate } from '../../hooks/useAppSettings'

/**
 * Outreach email templates. Admins can replace these on System settings; until
 * then the outreach screen uses the built-in three below.
 *
 * Placeholders, filled from the outreach dialog's fields:
 *   {greeting}  "Hi Anna," or "Hello,"      {contact}   contact's first name
 *   {company}   company name                {location}  depot / area
 *   {offering}  what's on offer             {details}   the extra details paragraph
 *   {sender}    your name                   {title}     your job title
 *   {signoff}   the signature from settings, or "Best regards," with your name and title
 */
export const PLACEHOLDERS = ['greeting', 'contact', 'company', 'location', 'offering', 'details', 'sender', 'title', 'signoff'] as const

export const BUILTIN_TEMPLATES: (OutreachTemplate & { desc?: string })[] = [
  {
    id: 'cold_intro',
    name: 'Cold Introduction',
    desc: 'Standard supply inquiry & introductory outreach',
    subject: 'Container supply & availability for {company}',
    body: `{greeting}

I hope this email finds you well.

I'm reaching out from our sales team regarding shipping container equipment and availability in {location}. We currently have certified {offering} ready for immediate dispatch and release.{details}

Would {company} be open to a quick quote or having our current equipment and price sheet on hand for your upcoming container needs?

{signoff}`,
  },
  {
    id: 'inventory_promo',
    name: 'Inventory & Pricing',
    desc: 'Promote available container stock and quick dispatch',
    subject: 'Available container inventory & depot rates — {company}',
    body: `{greeting}

We currently have available surplus inventory of {offering} positioned near {location}, ready for prompt pickup or direct delivery.{details}

All units are thoroughly inspected, wind & water tight (WWT) or cargo worthy (CW). Please let me know if you would like current depot pricing, photos, or a quick quote today.

{signoff}`,
  },
  {
    id: 'followup',
    name: 'Follow-Up / Check-In',
    desc: 'Follow up on previous container inquiry or pricing',
    subject: 'Following up — Container equipment for {company}',
    body: `{greeting}

Just following up on my previous note regarding container equipment supply for {company}.

We have newly released units of {offering} available in {location}.{details}

Please feel free to reply directly here if there is anything we can price out for you this week.

{signoff}`,
  },
]

export type TemplateParams = {
  contact: string
  company: string
  location: string
  offering: string
  details: string
  sender: string
  title?: string
}

/** Fill a template's subject and body. `signature` (System settings) replaces the default sign-off. */
export const renderTemplate = (template: OutreachTemplate, params: TemplateParams, signature = '') => {
  const sender = params.sender || 'Sales Team'
  const title = params.title?.trim() ?? ''
  const fillBasic = (text: string) => text
    .replace(/\{sender\}/g, sender)
    .replace(/\{title\}/g, title)
  const signoff = signature.trim()
    ? fillBasic(signature.trim()).replace(/\n{3,}/g, '\n\n')
    : `Best regards,\n${sender}${title ? `\n${title}` : ''}`
  const values: Record<string, string> = {
    greeting: params.contact ? `Hi ${params.contact},` : 'Hello,',
    contact: params.contact || 'there',
    company: params.company || 'your team',
    location: params.location || 'your area',
    offering: params.offering || '20ft & 40ft shipping containers',
    details: params.details ? `\n\n${params.details}` : '',
    sender,
    title,
    signoff,
  }
  const fill = (text: string) => text.replace(/\{(\w+)\}/g, (match, key) => (key in values ? values[key] : match))
  return { subject: fill(template.subject), body: fill(template.body) }
}
