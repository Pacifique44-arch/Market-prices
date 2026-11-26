import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react'
import { isSupabaseConfigured, supabase } from './supabase.js'

const AuthContext = createContext(null)

async function loadUserProfile(authUser) {
  if (!authUser || !supabase) return null

  const fallbackName =
    authUser.user_metadata?.full_name ||
    authUser.email?.split('@')[0] ||
    'Farmer'

  const { data, error } = await supabase
    .from('profiles')
    .select('id, full_name, role')
    .eq('id', authUser.id)
    .maybeSingle()

  if (error || !data) {
    return {
      id: authUser.id,
      full_name: fallbackName,
      role: 'farmer',
    }
  }

  return {
    id: data.id,
    full_name: data.full_name || fallbackName,
    role: data.role || 'farmer',
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [profile, setProfile] = useState(null)
  const [loading, setLoading] = useState(isSupabaseConfigured)

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      setLoading(false)
      return undefined
    }

    let active = true

    supabase.auth
      .getSession()
      .then(async ({ data }) => {
        if (!active) return
        const sessionUser = data?.session?.user ?? null
        setUser(sessionUser)
        if (sessionUser) {
          const loaded = await loadUserProfile(sessionUser)
          if (active) setProfile(loaded)
        } else {
          setProfile(null)
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    const { data: listener } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        const sessionUser = session?.user ?? null
        setUser(sessionUser)
        if (!sessionUser) {
          setProfile(null)
          setLoading(false)
          return
        }
        // Load profile asynchronously without blocking the auth state callback
        loadUserProfile(sessionUser).then((loaded) => {
          if (active) {
            setProfile(loaded)
            setLoading(false)
          }
        })
      },
    )

    return () => {
      active = false
      listener?.subscription?.unsubscribe()
    }
  }, [])

  const signIn = useCallback(async (email, password) => {
    if (!isSupabaseConfigured || !supabase) {
      throw new Error('Supabase environment variables are not configured.')
    }

    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    })

    if (error) throw error

    const signedInUser = data?.user ?? null
    setUser(signedInUser)
    if (signedInUser) {
      const loaded = await loadUserProfile(signedInUser)
      setProfile(loaded)
    }

    return data
  }, [])

  const signUp = useCallback(async (fullName, email, password) => {
    if (!isSupabaseConfigured || !supabase) {
      throw new Error('Supabase environment variables are not configured.')
    }

    const cleanName = fullName.trim()
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: {
          full_name: cleanName,
        },
      },
    })

    if (error) throw error

    const createdUser = data?.user ?? null
    const session = data?.session ?? null

    if (createdUser && session) {
      setUser(createdUser)
      if (cleanName) {
        await supabase
          .from('profiles')
          .update({ full_name: cleanName })
          .eq('id', createdUser.id)
      }
      const loaded = await loadUserProfile(createdUser)
      setProfile(loaded)
    }

    return { user: createdUser, session }
  }, [])

  const signOut = useCallback(async () => {
    if (!isSupabaseConfigured || !supabase) return
    await supabase.auth.signOut()
    setUser(null)
    setProfile(null)
  }, [])

  const value = useMemo(
    () => ({
      user,
      profile,
      loading,
      signIn,
      signUp,
      signOut,
    }),
    [user, profile, loading, signIn, signUp, signOut],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    throw new Error('useAuth must be used inside an AuthProvider.')
  }
  return ctx
}

