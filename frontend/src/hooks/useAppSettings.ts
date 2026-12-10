import { useEffect, useState } from 'react'
import { api } from '../lib/api'
import { fetchCached, getFromCache, invalidateCache } from '../lib/dataCache'
import { setExportCompany } from '../lib/exporters'

/**
 * The System settings an admin configures (GET /settings/app, migration 084).
 * Sign-up and notification settings are only returned to admins.
 */

export type OutreachTemplate = { id: string; name: string; subject: string; body: string }

export type AppSettings = {
  signup?: { require_approval: boolean; allowed_domains: string[]; default_role: 'sales_manager' | 'procurement' | 'operations' }
  documents: {
    quote_validity_days: number | null
    contract_prefix: string
    company: { name: string; address: string; phone: string; email: string; website: string }
  }
  reasons: { removal: string[]; loss: string[] }
  outreach: { signature: string; templates: OutreachTemplate[] }
  notifications?: { inquiry_pending_validation: boolean; inquiry_approved: boolean; inquiry_rejected: boolean }
}

const KEY = 'settings:app'

// Every mounted useAppSettings, so a save updates all of them at once.
const listeners = new Set<(s: AppSettings) => void>()

export const loadAppSettings = () =>
  fetchCached<AppSettings>(KEY, () => api.get('/settings/app').then(res => res.data.data), 300_000)
    .then(settings => {
      // PDF exports read the company details outside React.
      if (settings?.documents?.company) setExportCompany(settings.documents.company)
      return settings
    })

/** Drop the cached copy after a save so every screen reads the new values. */
export const refreshAppSettings = async () => {
  invalidateCache(KEY)
  const settings = await loadAppSettings()
  listeners.forEach(listener => listener(settings))
  return settings
}

export const useAppSettings = () => {
  const [settings, setSettings] = useState<AppSettings | undefined>(() => getFromCache<AppSettings>(KEY))
  useEffect(() => {
    let cancelled = false
    loadAppSettings().then(s => { if (!cancelled) setSettings(s) }).catch(() => {})
    listeners.add(setSettings)
    return () => { cancelled = true; listeners.delete(setSettings) }
  }, [])
  return settings
}
