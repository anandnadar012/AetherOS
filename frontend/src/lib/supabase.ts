import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim()
const supabasePublicKey = (
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? import.meta.env.VITE_SUPABASE_ANON_KEY
)?.trim()

const hasUsableConfig = Boolean(
  supabaseUrl &&
  supabasePublicKey &&
  !supabasePublicKey.toLowerCase().includes('your_supabase_')
)

export const isSupabaseConfigured = hasUsableConfig

export const supabase = hasUsableConfig
  ? createClient(supabaseUrl!, supabasePublicKey!, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null
