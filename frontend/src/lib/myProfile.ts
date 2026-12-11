import { useSyncExternalStore } from 'react'
import { supabase } from '../config/supabase'

/**
 * The signed-in user's own profile fields that show around the app (top bar, account
 * menu). Loaded once after sign-in and updated in place by Account Settings, so a new
 * name or picture shows everywhere without a reload.
 */
export type MyProfile = {
  id: string
  email: string | null
  username: string | null
  full_name: string | null
  phone: string | null
  avatar_path: string | null
}

let current: MyProfile | null = null
const listeners = new Set<() => void>()
const emit = () => listeners.forEach(l => l())

export const loadMyProfile = async (userId: string) => {
  // Select the whole row so this still works before migration 085 adds avatar_path
  // and phone (they read as missing until then).
  const { data, error } = await supabase.from('profiles').select('*').eq('id', userId).single()
  if (error) throw error
  current = {
    id: data.id,
    email: data.email ?? null,
    username: data.username ?? null,
    full_name: data.full_name ?? null,
    phone: data.phone ?? null,
    avatar_path: data.avatar_path ?? null,
  }
  emit()
  return current
}

export const patchMyProfile = (patch: Partial<MyProfile>) => {
  if (!current) return
  current = { ...current, ...patch }
  emit()
}

export const clearMyProfile = () => { current = null; emit() }

/** The signed-in user's profile outside React (e.g. "Prepared by" on exports). */
export const getMyProfile = () => current

export const useMyProfile = () =>
  useSyncExternalStore(cb => { listeners.add(cb); return () => { listeners.delete(cb) } }, () => current)

/** Public URL of a picture in the avatars bucket. */
export const avatarUrl = (path: string | null | undefined) =>
  path ? supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl : null

/** Up to two initials from a name, falling back to the start of an email or username. */
export const initialsOf = (name: string | null | undefined, fallback?: string | null) => {
  const words = (name ?? '').trim().split(/\s+/).filter(Boolean)
  if (words.length >= 2) return (words[0][0] + words[words.length - 1][0]).toUpperCase()
  const one = words[0] ?? (fallback ?? '').split('@')[0]
  return (one.slice(0, 2) || '?').toUpperCase()
}
