import { useQuery, useQueryClient } from '@tanstack/react-query'
import { createContext, useContext, useMemo, type ReactNode } from 'react'
import { source } from '@/data/hooks'
import type { Me } from '@/data/types'
import { capabilitiesFor } from './access'

type Session = {
  me: Me | null
  loading: boolean
  caps: string[]
  has: (k: string) => boolean
  refresh: () => Promise<void>
  signOut: () => Promise<void>
}

const SessionContext = createContext<Session | null>(null)

export function SessionProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['me'], queryFn: () => source.me(), staleTime: 5 * 60_000 })
  const value = useMemo<Session>(() => {
    const me = q.data ?? null
    const caps = me ? capabilitiesFor(me.capabilities) : []
    return {
      me,
      loading: q.isPending,
      caps,
      has: (k) => caps.includes(k),
      refresh: async () => {
        await qc.invalidateQueries({ queryKey: ['me'] })
      },
      signOut: async () => {
        await source.signOut()
        qc.clear()
        await qc.invalidateQueries({ queryKey: ['me'] })
      },
    }
  }, [q.data, q.isPending, qc])
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
}

export function useSession(): Session {
  const s = useContext(SessionContext)
  if (!s) throw new Error('useSession needs SessionProvider')
  return s
}
