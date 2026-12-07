import { useEffect } from 'react'
import { AuthProvider } from './AuthProvider'
import { useAuth } from './auth-context'
import { AuthenticationScreen } from './AuthenticationScreen'
import { ProfileProvider } from '../profile/ProfileProvider'
import { useProfile } from '../profile/profile-context'
import { isTemporaryUsername } from '../profile/profile-service'
import { ProfileOnboarding } from '../profile/ProfileOnboarding'
import { TaskProvider } from '../tasks/TaskProvider'
import { HabitProvider } from '../habits/HabitProvider'
import { RoutineProvider } from '../routines/RoutineProvider'
import { StepTrackingProvider } from '../fitness/StepTrackingProvider'
import { isNativeAndroid, stopNativeTrackingForLogout } from '../fitness/step-sensor'
import type { ReactNode } from 'react'
import './auth.css'
import '../profile/profile.css'

export function AuthGate({ children }: { children: ReactNode }) {
  return <AuthProvider><AuthStateGate>{children}</AuthStateGate></AuthProvider>
}

function AuthStateGate({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth()

  useEffect(() => {
    if (!user && isNativeAndroid()) void stopNativeTrackingForLogout().catch(() => undefined)
  }, [user])

  useEffect(() => {
    if (loading) return

    const syncAuthLocation = () => {
      if (!user) {
        if (window.location.pathname !== '/login') {
          const currentPath = window.location.pathname
          const appPaths = ['/', '/planner', '/habits', '/routines', '/analytics', '/fitness', '/library', '/music', '/journal', '/ai-coach']
          try {
            window.sessionStorage.setItem('aetheros.returnPath', appPaths.includes(currentPath) ? currentPath : '/')
          } catch {
            // Routing still works when browser storage is unavailable.
          }
          window.history.replaceState({}, '', '/login')
        }
        return
      }

      if (window.location.pathname === '/login') {
        let returnPath = '/'
        try {
          const savedPath = window.sessionStorage.getItem('aetheros.returnPath')
          if (savedPath && ['/', '/planner', '/habits', '/routines', '/analytics', '/fitness', '/library', '/music', '/journal', '/ai-coach'].includes(savedPath)) {
            returnPath = savedPath
          }
          window.sessionStorage.removeItem('aetheros.returnPath')
        } catch {
          // The dashboard is the safe default when browser storage is unavailable.
        }
        window.history.replaceState({}, '', returnPath)
        window.dispatchEvent(new PopStateEvent('popstate'))
      }
    }

    syncAuthLocation()
    window.addEventListener('popstate', syncAuthLocation)
    return () => window.removeEventListener('popstate', syncAuthLocation)
  }, [loading, user])

  if (loading) {
    return <main className="auth-loading" aria-label="Restoring your session" aria-live="polite">
      <span className="auth-mark" aria-hidden="true">✦</span>
      <span>Restoring your AetherOS session…</span>
    </main>
  }

  return user
    ? <ProfileProvider key={user.id}><TaskProvider><HabitProvider><RoutineProvider><ProfileStateGate>{children}</ProfileStateGate></RoutineProvider></HabitProvider></TaskProvider></ProfileProvider>
    : <AuthenticationScreen />
}

function ProfileStateGate({ children }: { children: ReactNode }) {
  const { profile, loading, error, refreshProfile } = useProfile()
  const { signOut, user } = useAuth()

  if (loading) {
    return <main className="auth-loading" aria-label="Loading your profile" aria-live="polite">
      <span className="auth-mark" aria-hidden="true">✦</span>
      <span>Loading your profile…</span>
    </main>
  }

  if (error || !profile) {
    const missing = !error && !profile
    return <main className="profile-state-shell">
      <section className="profile-state-card" aria-labelledby="profile-state-title">
        <span className="auth-mark" aria-hidden="true">✦</span>
        <h1 id="profile-state-title">{missing ? 'Profile not found' : 'We could not load your profile'}</h1>
        <p>{missing ? 'Your account does not have a profile yet. Try loading it again, or sign out and contact support if the issue continues.' : error}</p>
        <div className="profile-state-actions">
          <button type="button" onClick={() => { void refreshProfile() }}>Try again</button>
          <button type="button" onClick={() => { void signOut() }}>Log out</button>
        </div>
      </section>
    </main>
  }

  if (isTemporaryUsername(profile.username)) return <ProfileOnboarding />
  if (!user) return null
  return <StepTrackingProvider key={user.id} ownerId={user.id} timezone={profile.timezone}>{children}</StepTrackingProvider>
}
