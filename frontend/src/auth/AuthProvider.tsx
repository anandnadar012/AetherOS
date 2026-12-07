import { useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { isSupabaseConfigured, supabase } from '../lib/supabase'
import { AuthContext, type AuthContextValue } from './auth-context'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(isSupabaseConfigured)

  useEffect(() => {
    if (!supabase) return

    let active = true
    let restoring = true
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!active || event === 'INITIAL_SESSION') return
      setSession(nextSession)
      if (!restoring) setLoading(false)
    })

    void (async () => {
      try {
        const { data, error } = await supabase.auth.getSession()
        if (error) throw error

        if (!data.session) {
          if (active) setSession(null)
          return
        }

        // getSession restores the local session; getUser validates it with Auth.
        const { data: userData, error: userError } = await supabase.auth.getUser(data.session.access_token)
        if (userError || !userData.user) {
          if (active) {
            await supabase.auth.signOut({ scope: 'local' })
            setSession(null)
          }
          return
        }

        if (active) {
          setSession({ ...data.session, user: userData.user })
        }
      } catch {
        // Invalid or unreadable stored sessions fail closed and return to sign in.
        if (active) {
          await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined)
          setSession(null)
        }
      } finally {
        restoring = false
        if (active) setLoading(false)
      }
    })()

    return () => {
      active = false
      subscription.unsubscribe()
    }
  }, [])

  const value = useMemo<AuthContextValue>(() => ({
    user: session?.user ?? null,
    loading,
    configured: isSupabaseConfigured,
    async signIn(email, password) {
      if (!supabase) return 'Supabase is not configured yet.'
      const { error } = await supabase.auth.signInWithPassword({ email, password })
      return error ? 'Unable to sign in with those details. Check your email and password.' : null
    },
    async signUp(email, password, displayName, username) {
      if (!supabase) return 'Supabase is not configured yet.'
      const metadata = {
        display_name: displayName.trim(),
        username: username.trim().toLowerCase(),
      }
      const { error } = await supabase.auth.signUp({ email, password, options: { data: metadata } })
      if (!error) return null
      if (/password/i.test(error.message)) return 'Use a stronger password and try again.'
      if (/username|23505|unique|database error creating new user/i.test(error.message)) return 'That username may already be taken. Try a different one.'
      return 'Unable to create your account right now. Check your details and try again.'
    },
    async signOut() {
      if (!supabase) return null
      const { error } = await supabase.auth.signOut({ scope: 'local' })
      if (error) return 'Could not clear this session. Please try again.'
      setSession(null)
      return null
    },
  }), [session, loading])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
