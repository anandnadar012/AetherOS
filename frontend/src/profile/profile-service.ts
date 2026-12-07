import { supabase } from '../lib/supabase'

export interface Profile {
  id: string
  username: string
  display_name: string
  avatar_path: string | null
  timezone: string
  created_at: string
  updated_at: string
}

export interface ProfileUpdate {
  username: string
  display_name: string
  timezone: string
}

export type ProfileErrorCode = 'unavailable' | 'unauthenticated' | 'load' | 'missing' | 'invalid' | 'username-taken' | 'save'

export class ProfileServiceError extends Error {
  readonly code: ProfileErrorCode

  constructor(code: ProfileErrorCode, message: string) {
    super(message)
    this.name = 'ProfileServiceError'
    this.code = code
  }
}

export const USERNAME_PATTERN = /^[a-z][a-z0-9_]{2,23}$/
const PROFILE_COLUMNS = 'id,username,display_name,avatar_path,timezone,created_at,updated_at'

export function normalizeUsername(username: string) {
  return username.trim().toLowerCase()
}

export function isTemporaryUsername(username: string) {
  return /^u_[0-9a-f]{22}$/.test(username)
}

async function getAuthenticatedUserId() {
  if (!supabase) throw new ProfileServiceError('unavailable', 'Profile services are not configured.')
  const { data, error } = await supabase.auth.getUser()
  if (error || !data.user) {
    throw new ProfileServiceError('unauthenticated', 'Your session could not be verified. Please sign in again.')
  }
  return data.user.id
}

export async function fetchCurrentProfile(): Promise<Profile | null> {
  if (!supabase) throw new ProfileServiceError('unavailable', 'Profile services are not configured.')
  const userId = await getAuthenticatedUserId()
  const { data, error } = await supabase
    .from('profiles')
    .select(PROFILE_COLUMNS)
    .eq('id', userId)
    .maybeSingle()

  if (error) throw new ProfileServiceError('load', 'We could not load your profile. Please try again.')
  return data as Profile | null
}

export async function updateCurrentProfile(input: ProfileUpdate): Promise<Profile> {
  if (!supabase) throw new ProfileServiceError('unavailable', 'Profile services are not configured.')

  const username = normalizeUsername(input.username)
  const displayName = input.display_name.trim()
  const timezone = input.timezone.trim()
  if (!USERNAME_PATTERN.test(username) || displayName.length < 1 || displayName.length > 60 || timezone.length < 1 || timezone.length > 100) {
    throw new ProfileServiceError('invalid', 'Check your username, display name, and timezone, then try again.')
  }

  const userId = await getAuthenticatedUserId()
  const { data, error } = await supabase
    .from('profiles')
    .update({ username, display_name: displayName, timezone })
    .eq('id', userId)
    .select(PROFILE_COLUMNS)
    .single()

  if (error?.code === '23505' || error?.message.includes('profiles_username_key')) {
    throw new ProfileServiceError('username-taken', 'That username is already taken. Please choose another one.')
  }
  if (error) throw new ProfileServiceError('save', 'We could not save your profile. Please try again.')
  if (!data) throw new ProfileServiceError('missing', 'Your profile could not be found. Please refresh and try again.')
  return data as Profile
}

export function isValidTimezone(timezone: string) {
  const value = timezone.trim()
  if (!value) return false
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value })
    return true
  } catch {
    return false
  }
}
