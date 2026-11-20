import { createContext, use, useCallback, useEffect, useLayoutEffect, useMemo, useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { SEEDED_TENANT_ID, useWorkspaces } from '@/domain/company/company'
import type { Person, Tenant } from '@/data/types'
import { newPerson } from '@/domain/people/people'
import { authorityFor, can as canFor, roleName, setServerAuthority, useAuthority } from './permissions'
import { endSession as endApiSession, fetchMe, fetchMemberships, type Membership } from '@/shared/lib/api'
import { fetchAccount, pollAccount, signOut as endAccountSession, type Account } from './auth.api'
import { capabilitiesFor, roleKindFor, roleLabelFor } from './serverCaps'
import { clearLastSeen, readLastSeen, writeLastSeen, type LastSeen } from './lastSeen'
import { AppError, serviceDown } from '@/shared/lib/errors'
import { announceSignOut, onSignOutElsewhere } from './crossTab'
import { onUnauthorized } from '@/shared/lib/http/client'
import { DEMO_IDENTITY } from '@/shared/lib/demo'
import { setLogContext } from '@/shared/lib/log'
import { setAppearanceOwner } from '@/shared/lib/appearance'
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
  navOpen: boolean
  authority: 'server' | 'seed'
  authState: AuthState
  serverAnswered: boolean
  memberships: Membership[]
  account: Account | null
  identity: LastSeen | null
  returning: LastSeen | null
  notYou: () => void
  signInAs: (id: string) => void
  signOut: () => Promise<void>
  switchTenant: (id: string) => void
  setNavOpen: (open: boolean) => void
  can: (capability: string) => boolean
  roleLabel: string
}

const SessionContext = createContext<SessionValue | null>(null)

const isServerTenantId = (id: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)

const POLL_MS = 60_000

const NO_TENANT: Tenant = { id: '', name: '', plan: '', state: '' }

export function SessionProvider({ children }: { children: ReactNode }) {
  const [meId, setMeId] = useState<string | null>(() => readSeedSession())
  const [pickedTenantId, setTenantId] = useState(SEEDED_TENANT_ID || NO_TENANT.id)
  const [navOpen, setNavOpen] = useState(false)
  const queryClient = useQueryClient()

  const account = useQuery({
    queryKey: ['account'],
    queryFn: fetchAccount,
    retry: false,
    staleTime: 5 * 60_000,
  })
  const locked = account.error instanceof AppError && account.error.idle
  const [seen, setSeen] = useState<LastSeen | null>(readLastSeen)
  const fresh = account.data
  if (fresh && (seen?.account_id !== fresh.account_id || seen.name !== fresh.name || seen.email !== fresh.email || seen.company_name !== fresh.company_name || seen.tenant_id !== fresh.tenant_id)) {
    setSeen({ account_id: fresh.account_id, tenant_id: fresh.tenant_id, email: fresh.email, name: fresh.name, company_name: fresh.company_name })
  }
  const backendAnswered = account.error instanceof AppError && account.error.status === 401
  const unreachable = serviceDown(account.error, DEMO_IDENTITY)
  const ended = backendAnswered && !locked
  const known = ended ? null : (account.data ?? null)
  const identity = ended ? null : (known ? seen : locked ? seen : null)
  const onBackend = known !== null
  const answered = onBackend || backendAnswered

  const memberships = useQuery({
    queryKey: ['memberships'],
    queryFn: () => fetchMemberships(null),
    retry: false,
    staleTime: 5 * 60_000,
    enabled: account.isError && account.data === undefined && !backendAnswered && !unreachable,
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
    enabled: header !== null && !onBackend && !identity,
  })

  const accountCaps = useMemo(() => (known ? capabilitiesFor(known.capabilities) : null), [known])
  const serverCaps = accountCaps ?? me.data?.capabilities

  const bootstrapping =
    account.isPending ||
    (account.isError && account.data === undefined && !backendAnswered && !unreachable && (memberships.isPending || (header !== null && me.isPending)))

  const authState: AuthState = bootstrapping
    ? 'loading'
    : locked
      ? 'locked'
      : onBackend || me.isSuccess
        ? 'authenticated'
        : meId && !backendAnswered
          ? 'demo'
          : 'anonymous'

  const staff = useStaff()
  const person = useMemo<Person>(() => {
    if (identity) {
      return {
        ...newPerson(),
        id: identity.account_id,
        n: identity.name,
        e: identity.email,
        r: roleKindFor(accountCaps ?? []),
      }
    }
    const ref = me.data?.person?.ref
    return findPerson(staff, ref) ?? findPerson(staff, meId) ?? staff[0] ?? newPerson()
  }, [identity, accountCaps, me.data?.person?.ref, meId, staff])

  const workspaces = useWorkspaces()
  const tenant = useMemo<Tenant>(() => {
    if (identity) return { id: identity.tenant_id, name: identity.company_name, plan: '', state: '' }
    const fromServer = memberships.data?.find((t) => t.id === tenantId)
    if (fromServer) {
      return { id: fromServer.id, name: fromServer.name, plan: fromServer.plan, state: fromServer.state }
    }
    if (me.data?.tenant && isServerTenantId(tenantId)) {
      const t = me.data.tenant
      return { id: t.id, name: t.name, plan: t.plan, state: t.state }
    }
    return workspaces.find((t) => t.id === tenantId) ?? workspaces[0] ?? NO_TENANT
  }, [identity, memberships.data, me.data, tenantId, workspaces])

  const themeOwner = authState === 'authenticated' || authState === 'demo' || authState === 'locked' ? person.id : null

  useEffect(() => setAppearanceOwner(themeOwner), [themeOwner])

  useLayoutEffect(() => {
    setServerAuthority(serverCaps ? person.id : null, serverCaps ?? null)
  }, [serverCaps, person.id])

  useEffect(() => {
    if (known) writeLastSeen({ account_id: known.account_id, tenant_id: known.tenant_id, email: known.email, name: known.name, company_name: known.company_name })
    else if (authState === 'anonymous') clearLastSeen()
  }, [known, authState])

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

  const notYou = useCallback(() => {
    clearLastSeen()
    setSeen(null)
  }, [])

  const signInAs = useCallback((id: string) => {
    if (!DEMO_IDENTITY) return
    startSeedSession(id)
    setMeId(id)
  }, [])

  const forget = useCallback(async () => {
    endSeedSession()
    clearLastSeen()
    setSeen(null)
    setMeId(null)
    await queryClient.resetQueries()
  }, [queryClient])

  const signedInOnServer = known !== null || identity !== null

  const signOut = useCallback(async () => {
    if (signedInOnServer) await endAccountSession()
    else await endApiSession()
    announceSignOut()
    await forget()
  }, [forget, signedInOnServer])

  useEffect(() => onSignOutElsewhere(() => void forget()), [forget])

  useEffect(
    () =>
      onUnauthorized((error) => {
        if (error.idle) {
          void queryClient.invalidateQueries({ queryKey: ['account'] })
          return
        }
        announceSignOut()
        void forget()
      }),
    [forget, queryClient],
  )

  const watching = authState === 'authenticated' && known !== null

  useEffect(() => {
    if (!watching) return
    const check = () => {
      if (document.visibilityState === 'hidden') return
      pollAccount()
        .then((next) => queryClient.setQueryData(['account'], next))
        .catch((error: unknown) => {
          if (error instanceof AppError && error.status === 401) void queryClient.invalidateQueries({ queryKey: ['account'] })
        })
    }
    const timer = setInterval(check, POLL_MS)
    window.addEventListener('focus', check)
    document.addEventListener('visibilitychange', check)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', check)
      document.removeEventListener('visibilitychange', check)
    }
  }, [watching, queryClient])

  const value = useMemo<SessionValue>(
    () => ({
      me: person,
      tenant,
      navOpen,
      authority,
      authState,
      serverAnswered: answered || locked,
      memberships: memberships.data ?? [],
      account: known,
      identity,
      returning: authState === 'anonymous' ? seen : null,
      notYou,
      signInAs,
      signOut,
      switchTenant: setTenantId,
      setNavOpen,
      can,
      roleLabel: accountCaps ? roleLabelFor(accountCaps) : roleName(person.r),
    }),
    [person, tenant, navOpen, authority, authState, answered, locked, memberships.data, known, identity, seen, accountCaps, notYou, signInAs, signOut, can],
  )

  return <SessionContext value={value}>{children}</SessionContext>
}

export function useSession(): SessionValue {
  const ctx = use(SessionContext)
  if (!ctx) throw new Error('useSession must be used inside <SessionProvider>')
  return ctx
}
