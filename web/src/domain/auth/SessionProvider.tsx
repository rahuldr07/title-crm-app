import { createContext, use, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { SEEDED_TENANT_ID, useWorkspaces } from '@/domain/company/company'
import type { Person, Tenant } from '@/data/types'
import { newPerson } from '@/domain/people/people'
import { authorityFor, can as canFor, roleName, setServerAuthority, useAuthority } from './permissions'
import { endSession as endApiSession, fetchMe, fetchMemberships, type Membership } from '@/shared/lib/api'
import { fetchAccount, signOut as endAccountSession, type Account } from './auth.api'
import { AppError } from '@/shared/lib/errors'
import { announceSignOut, onSignOutElsewhere } from './crossTab'
import { onUnauthorized } from '@/shared/lib/http/client'
import { DEMO_IDENTITY } from '@/shared/lib/demo'
import { setLogContext } from '@/shared/lib/log'
import { useRoles } from '@/domain/auth/roles'
import { useStaff, findPerson } from '@/domain/people/roster'
import {
  endSession as endSeedSession,
  readSession as readSeedSession,
  startSession as startSeedSession,
} from './seedSession'

type AuthState = 'loading' | 'authenticated' | 'anonymous' | 'demo' | 'locked'

interface SessionValue {
  me: Person
  tenant: Tenant
  theme: Theme
  navOpen: boolean
  authority: 'server' | 'seed'
  authState: AuthState
  serverAnswered: boolean
  memberships: Membership[]
  account: Account | null
  refreshAccount: () => Promise<void>
  signInAs: (id: string) => void
  signOut: () => Promise<void>
  switchTenant: (id: string) => void
  toggleTheme: () => void
  setNavOpen: (open: boolean) => void
  can: (capability: string) => boolean
  roleLabel: string
}

const SessionContext = createContext<SessionValue | null>(null)

const isServerTenantId = (id: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)

const NO_TENANT: Tenant = { id: '', name: '', plan: '', state: '' }

type Theme = 'light' | 'dark'

const themeKey = (personId: string) => `titlecrm.theme.${personId}`

function storedTheme(personId: string): string | null {
  try {
    return localStorage.getItem(themeKey(personId))
  } catch {
    return null
  }
}

function keepTheme(personId: string, theme: Theme): void {
  try {
    localStorage.setItem(themeKey(personId), theme)
  } catch {
    return
  }
}

function themeFor(personId: string | null): Theme {
  const saved = personId ? storedTheme(personId) : null
  if (saved === 'light' || saved === 'dark') return saved
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [meId, setMeId] = useState<string | null>(() => readSeedSession())
  const [pickedTenantId, setTenantId] = useState(SEEDED_TENANT_ID || NO_TENANT.id)
  const [picked, setPicked] = useState<{ owner: string | null; theme: Theme } | null>(null)
  const [navOpen, setNavOpen] = useState(false)
  const queryClient = useQueryClient()

  const account = useQuery({
    queryKey: ['account'],
    queryFn: fetchAccount,
    retry: false,
    staleTime: 5 * 60_000,
  })
  const locked = account.error instanceof AppError && account.error.idle
  const [lastAccount, setLastAccount] = useState<Account | null>(null)
  if (account.data && account.data !== lastAccount) setLastAccount(account.data)
  const known = account.data ?? (locked ? lastAccount : null)
  const onBackend = account.isSuccess
  const backendAnswered = account.error instanceof AppError && account.error.status === 401
  const unreachable = account.error instanceof AppError && account.error.status === 0

  const memberships = useQuery({
    queryKey: ['memberships'],
    queryFn: () => fetchMemberships(null),
    retry: false,
    staleTime: 5 * 60_000,
    enabled: account.isError && !backendAnswered && !unreachable,
  })

  const tenantId = isServerTenantId(pickedTenantId)
    ? pickedTenantId
    : ((memberships.data?.find((t) => t.current) ?? memberships.data?.[0])?.id ?? pickedTenantId)

  const header = isServerTenantId(tenantId) ? tenantId : null

  const me = useQuery({
    queryKey: ['me', header],
    queryFn: () => fetchMe(header),
    retry: false,
    staleTime: 5 * 60_000,
    enabled: header !== null,
  })

  const serverCaps = me.data?.capabilities

  const bootstrapping =
    account.isPending ||
    (account.isError && !backendAnswered && !unreachable && (memberships.isPending || (header !== null && me.isPending)))

  const authState: AuthState = bootstrapping
    ? 'loading'
    : onBackend || me.isSuccess
      ? 'authenticated'
      : locked
        ? 'locked'
        : meId
          ? 'demo'
          : 'anonymous'

  const staff = useStaff()
  const person = useMemo<Person>(() => {
    const ref = me.data?.person?.ref
    const email = known?.email.toLowerCase()
    const byEmail = email ? staff.find((s) => (s.e ?? '').toLowerCase() === email) : undefined
    const named = known ? { ...(staff.find((s) => s.r === 'admin') ?? newPerson()), n: known.name } : undefined
    return (
      byEmail ??
      named ??
      findPerson(staff, ref) ??
      findPerson(staff, meId) ??
      staff[0] ??
      newPerson()
    )
  }, [known, me.data?.person?.ref, meId, staff])

  const workspaces = useWorkspaces()
  const tenant = useMemo<Tenant>(() => {
    if (known) {
      const seeded = workspaces.find((t) => t.id === SEEDED_TENANT_ID)
      return { id: SEEDED_TENANT_ID, name: known.company_name, plan: seeded?.plan ?? '', state: seeded?.state ?? '' }
    }
    const fromServer = memberships.data?.find((t) => t.id === tenantId)
    if (fromServer) {
      return { id: fromServer.id, name: fromServer.name, plan: fromServer.plan, state: fromServer.state }
    }
    if (me.data?.tenant && isServerTenantId(tenantId)) {
      const t = me.data.tenant
      return { id: t.id, name: t.name, plan: t.plan, state: t.state }
    }
    return workspaces.find((t) => t.id === tenantId) ?? workspaces[0] ?? NO_TENANT
  }, [known, memberships.data, me.data, tenantId, workspaces])

  const themeOwner = authState === 'authenticated' || authState === 'demo' || authState === 'locked' ? person.id : null
  const ownTheme = useMemo(() => themeFor(themeOwner), [themeOwner])
  const theme = picked?.owner === themeOwner ? picked.theme : ownTheme

  useEffect(() => {
    document.body.classList.toggle('dark', theme === 'dark')
  }, [theme])

  useEffect(() => {
    document.body.classList.toggle('navopen', navOpen)
  }, [navOpen])

  useEffect(() => {
    setServerAuthority(serverCaps ? person.id : null, serverCaps ?? null)
  }, [serverCaps, person.id])

  useEffect(() => {
    setLogContext({ tenant: tenant.id || undefined, role: themeOwner ? person.r : undefined })
  }, [tenant.id, themeOwner, person.r])

  const roles = useRoles()
  const held = useAuthority()
  const authority = authorityFor(person)
  const can = useCallback(
    (capability: string) => canFor(person, capability),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `roles` and `held` are read inside canFor
    [person, roles, held],
  )

  const signInAs = useCallback((id: string) => {
    if (!DEMO_IDENTITY) return
    startSeedSession(id)
    setMeId(id)
  }, [])

  const forget = useCallback(async () => {
    endSeedSession()
    setMeId(null)
    await queryClient.resetQueries()
  }, [queryClient])

  const signOut = useCallback(async () => {
    await Promise.all([endAccountSession(), endApiSession()])
    announceSignOut()
    await forget()
  }, [forget])

  const refreshAccount = useCallback(async () => {
    await queryClient.resetQueries({ queryKey: ['account'] })
  }, [queryClient])

  useEffect(() => onSignOutElsewhere(() => void forget()), [forget])

  useEffect(
    () =>
      onUnauthorized((error) => {
        if (error.idle) void queryClient.invalidateQueries({ queryKey: ['account'] })
        else void signOut()
      }),
    [signOut, queryClient],
  )

  const value = useMemo<SessionValue>(
    () => ({
      me: person,
      tenant,
      theme,
      navOpen,
      authority,
      authState,
      serverAnswered: onBackend || backendAnswered || locked,
      memberships: memberships.data ?? [],
      account: known,
      refreshAccount,
      signInAs,
      signOut,
      switchTenant: setTenantId,
      toggleTheme: () => {
        const next = theme === 'dark' ? 'light' : 'dark'
        if (themeOwner) keepTheme(themeOwner, next)
        setPicked({ owner: themeOwner, theme: next })
      },
      setNavOpen,
      can,
      roleLabel: roleName(person.r),
    }),
    [person, tenant, theme, themeOwner, navOpen, authority, authState, onBackend, backendAnswered, locked, memberships.data, known, refreshAccount, signInAs, signOut, can],
  )

  return <SessionContext value={value}>{children}</SessionContext>
}

export function useSession(): SessionValue {
  const ctx = use(SessionContext)
  if (!ctx) throw new Error('useSession must be used inside <SessionProvider>')
  return ctx
}
