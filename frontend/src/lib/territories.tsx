import { useEffect, useState } from 'react'
import { api } from './api'
import { STATE_PROVINCE_OPTIONS } from './places'
import type { Territory } from '../app/types'

/**
 * Service territories as a soft check: a record in a state or province the team doesn't
 * serve is still saved, but the form says so first. Blocking was ruled out -- an existing
 * customer can ask for delivery somewhere new, and the salesperson decides.
 */

let cached: Promise<Territory[]> | null = null

const loadTerritories = (): Promise<Territory[]> => {
  if (!cached) {
    cached = api.get('/settings/territories')
      .then(res => (res.data?.data ?? []) as Territory[])
      .catch(() => {
        cached = null // try again next time rather than remember a failure
        return []
      })
  }
  return cached
}

/** Drops the cached list, e.g. after an admin changes Service Territories. */
export const invalidateTerritories = () => { cached = null }

/**
 * The warning for `state`, or null when there is nothing to say: the value is blank or
 * not a recognisable US state / Canadian province, or it is an enabled territory.
 */
export const territoryWarning = (state: string, territories: Territory[]): string | null => {
  const value = state.trim().toUpperCase().replace(/\./g, '')
  if (!value || territories.length === 0) return null
  const place = STATE_PROVINCE_OPTIONS.find(s => s.code === value || s.name.toUpperCase() === value)
  if (!place) return null
  const territory = territories.find(t => t.name.toLowerCase() === place.name.toLowerCase())
  if (territory?.enabled) return null
  return territory
    ? `${place.name} is switched off in Service Territories. You can still save this record.`
    : `${place.name} is outside the service territories. You can still save this record.`
}

export const TerritoryWarning = ({ state }: { state: string }) => {
  const [territories, setTerritories] = useState<Territory[]>([])
  useEffect(() => {
    let alive = true
    loadTerritories().then(rows => { if (alive) setTerritories(rows) })
    return () => { alive = false }
  }, [])
  const warning = territoryWarning(state, territories)
  if (!warning) return null
  return (
    <div role="status" style={{ marginTop: 4, fontSize: 11.5, color: 'var(--amber)' }}>
      ⚠ {warning}
    </div>
  )
}
