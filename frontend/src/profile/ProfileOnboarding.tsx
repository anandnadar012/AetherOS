import { useState, type FormEvent } from 'react'
import { useAuth } from '../auth/auth-context'
import { useProfile } from './profile-context'
import { isValidTimezone, normalizeUsername, ProfileServiceError, USERNAME_PATTERN } from './profile-service'

function browserTimezone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || ''
  } catch {
    return ''
  }
}

export function ProfileOnboarding() {
  const { profile, saving, saveProfile } = useProfile()
  const { signOut } = useAuth()
  const [username, setUsername] = useState('')
  const [displayName, setDisplayName] = useState(profile?.display_name === 'New member' ? '' : profile?.display_name ?? '')
  const [timezone, setTimezone] = useState(() => {
    if (profile?.timezone && profile.timezone !== 'UTC') return profile.timezone
    return browserTimezone() || profile?.timezone || 'UTC'
  })
  const [error, setError] = useState('')

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')

    const normalizedUsername = normalizeUsername(username)
    const normalizedDisplayName = displayName.trim()
    const normalizedTimezone = timezone.trim()
    if (!USERNAME_PATTERN.test(normalizedUsername)) {
      setError('Choose a username with 3–24 letters, numbers, or underscores, starting with a letter.')
      return
    }
    if (normalizedDisplayName.length < 1 || normalizedDisplayName.length > 60) {
      setError('Your display name must be between 1 and 60 characters.')
      return
    }
    if (normalizedTimezone.length > 100 || !isValidTimezone(normalizedTimezone)) {
      setError('Enter a valid IANA timezone, such as Asia/Kolkata or Europe/London.')
      return
    }

    try {
      await saveProfile({
        username: normalizedUsername,
        display_name: normalizedDisplayName,
        timezone: normalizedTimezone,
      })
    } catch (requestError) {
      setError(requestError instanceof ProfileServiceError
        ? requestError.message
        : 'We could not save your profile. Please try again.')
    }
  }

  return <main className="profile-onboarding-shell">
    <section className="profile-onboarding-card" aria-labelledby="profile-onboarding-title">
      <a className="auth-brand" href="/" aria-label="AetherOS home"><span className="auth-mark">✦</span><span>AETHER<span>OS</span></span></a>
      <p className="auth-eyebrow">YOUR PERSONAL SPACE</p>
      <h1 id="profile-onboarding-title">Make it yours.</h1>
      <p className="auth-intro">Choose the name and timezone you want to use in AetherOS. Your profile stays private.</p>
      <form className="auth-form profile-onboarding-form" onSubmit={handleSubmit}>
        <label htmlFor="onboarding-display-name">Display name</label>
        <input
          id="onboarding-display-name"
          value={displayName}
          onChange={event => setDisplayName(event.target.value)}
          autoComplete="name"
          maxLength={60}
          required
          aria-describedby="display-name-hint"
        />
        <small id="display-name-hint">Shown in your personal workspace. Up to 60 characters.</small>

        <label htmlFor="onboarding-username">Username</label>
        <input
          id="onboarding-username"
          value={username}
          onChange={event => setUsername(event.target.value)}
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={24}
          placeholder="your_name"
          required
          aria-describedby="username-hint"
        />
        <small id="username-hint">3–24 characters. Letters, numbers, and underscores; start with a letter. Uppercase is saved lowercase.</small>

        <label htmlFor="onboarding-timezone">Timezone</label>
        <input
          id="onboarding-timezone"
          value={timezone}
          onChange={event => setTimezone(event.target.value)}
          autoComplete="off"
          maxLength={100}
          placeholder="Asia/Kolkata"
          required
          aria-describedby="timezone-hint"
        />
        <small id="timezone-hint">Use an IANA timezone name. We started with your browser’s timezone when available.</small>

        {error && <p className="auth-message auth-error" role="alert">{error}</p>}
        <button className="auth-submit" type="submit" disabled={saving}>{saving ? 'Saving profile…' : 'Continue to AetherOS'}</button>
      </form>
      <button className="profile-onboarding-logout" type="button" onClick={() => { void signOut() }}>Log out</button>
    </section>
  </main>
}
