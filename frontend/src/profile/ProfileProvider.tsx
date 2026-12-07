import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { fetchCurrentProfile, ProfileServiceError, updateCurrentProfile, type Profile, type ProfileUpdate } from './profile-service'
import { ProfileContext, type ProfileContextValue } from './profile-context'

function messageForProfileError(error: unknown) {
  if (error instanceof ProfileServiceError) return error.message
  return 'We could not complete that profile request. Please try again.'
}

export function ProfileProvider({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const refreshProfile = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const currentProfile = await fetchCurrentProfile()
      setProfile(currentProfile)
      return currentProfile
    } catch (requestError) {
      setProfile(null)
      setError(messageForProfileError(requestError))
      return null
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    void (async () => {
      try {
        const currentProfile = await fetchCurrentProfile()
        if (active) setProfile(currentProfile)
      } catch (requestError) {
        if (active) {
          setProfile(null)
          setError(messageForProfileError(requestError))
        }
      } finally {
        if (active) setLoading(false)
      }
    })()
    return () => { active = false }
  }, [])

  const saveProfile = useCallback(async (input: ProfileUpdate) => {
    setSaving(true)
    setError(null)
    try {
      await updateCurrentProfile(input)
      const refreshed = await fetchCurrentProfile()
      if (!refreshed) throw new ProfileServiceError('missing', 'Your profile could not be found after saving. Please try again.')
      setProfile(refreshed)
      return refreshed
    } catch (requestError) {
      const message = messageForProfileError(requestError)
      setError(message)
      throw new ProfileServiceError(
        requestError instanceof ProfileServiceError ? requestError.code : 'save',
        message,
      )
    } finally {
      setSaving(false)
    }
  }, [])

  const value = useMemo<ProfileContextValue>(() => ({
    profile,
    loading,
    saving,
    error,
    refreshProfile,
    saveProfile,
  }), [profile, loading, saving, error, refreshProfile, saveProfile])

  return <ProfileContext.Provider value={value}>{children}</ProfileContext.Provider>
}
