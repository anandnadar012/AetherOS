import { createContext, useContext } from 'react'
import type { Profile, ProfileUpdate } from './profile-service'

export interface ProfileContextValue {
  profile: Profile | null
  loading: boolean
  saving: boolean
  error: string | null
  refreshProfile: () => Promise<Profile | null>
  saveProfile: (input: ProfileUpdate) => Promise<Profile>
}

export const ProfileContext = createContext<ProfileContextValue | null>(null)

export function useProfile() {
  const context = useContext(ProfileContext)
  if (!context) throw new Error('useProfile must be used inside ProfileProvider')
  return context
}
