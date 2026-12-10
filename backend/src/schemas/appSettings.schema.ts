import { z } from 'zod';

/**
 * The System settings page, one schema per section (stored in app_settings,
 * migration 084). A section that was never saved falls back to DEFAULTS, which
 * match how the app behaved before these settings existed.
 */

const text = (max: number) => z.string().trim().max(max);
const reasonList = z.array(text(80).min(1, 'A reason cannot be empty.')).max(30, 'Keep the list to 30 reasons or fewer.')
  .transform(list => [...new Set(list)]);

export const APP_SETTING_SCHEMAS = {
  signup: z.object({
    require_approval: z.boolean(),
    allowed_domains: z.array(
      text(100).toLowerCase().regex(/^[a-z0-9.-]+\.[a-z]{2,}$/, 'Enter domains like yourcompany.com, without the @.'),
    ).max(20).transform(list => [...new Set(list)]),
    default_role: z.enum(['sales_manager', 'procurement', 'operations']),
  }),
  documents: z.object({
    quote_validity_days: z.number().int().min(1).max(365).nullable(),
    contract_prefix: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{1,6}$/, 'Use 1 to 6 letters or digits for the prefix.'),
    company: z.object({
      name: text(120),
      address: text(300),
      phone: text(60),
      email: text(120),
      website: text(200),
    }),
  }),
  reasons: z.object({
    removal: reasonList,
    loss: reasonList,
  }),
  outreach: z.object({
    signature: text(1000),
    templates: z.array(z.object({
      id: text(40).min(1),
      name: text(80).min(1, 'Give every template a name.'),
      subject: text(200),
      body: text(5000),
    })).max(20),
  }),
  notifications: z.object({
    inquiry_pending_validation: z.boolean(),
    inquiry_approved: z.boolean(),
    inquiry_rejected: z.boolean(),
  }),
} as const;

export type AppSettingKey = keyof typeof APP_SETTING_SCHEMAS;
export type AppSettings = { [K in AppSettingKey]: z.infer<(typeof APP_SETTING_SCHEMAS)[K]> };

export const APP_SETTING_KEYS = Object.keys(APP_SETTING_SCHEMAS) as AppSettingKey[];
export const isAppSettingKey = (key: string): key is AppSettingKey => key in APP_SETTING_SCHEMAS;

export const DEFAULT_APP_SETTINGS: AppSettings = {
  signup: { require_approval: false, allowed_domains: [], default_role: 'sales_manager' },
  documents: {
    quote_validity_days: null,
    contract_prefix: 'CT',
    company: { name: 'WaveContainers', address: '', phone: '', email: '', website: '' },
  },
  reasons: { removal: [], loss: [] },
  // Empty templates = the outreach screen keeps its built-in templates.
  outreach: { signature: '', templates: [] },
  notifications: { inquiry_pending_validation: true, inquiry_approved: true, inquiry_rejected: true },
};

/** Sections only admins may read (the rest are needed by everyday screens). */
export const ADMIN_ONLY_SETTINGS: AppSettingKey[] = ['signup', 'notifications'];
