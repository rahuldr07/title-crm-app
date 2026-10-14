import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useSession } from '@/domain/auth/SessionProvider'
import { fetchAlerts, fetchBadges, fetchDashboard } from './reports.api'
import { leaveServerReports, setServerReports, type ReportCaps, type ReportSlice } from './reportsBook'

export const REPORTS_KEY = ['reports']

const capsOf = (held: readonly string[]): ReportCaps => ({
  dashboard: held.includes('dashboard.view'),
  orders: held.includes('orders.view'),
  badges: held.includes('badges.view'),
  priced: held.includes('pricing'),
})

type Read<T> = { ok: true; value: T } | { ok: false }

const read = <T,>(work: Promise<T>): Promise<Read<T>> =>
  work.then(
    (value) => ({ ok: true as const, value }),
    () => ({ ok: false as const }),
  )

export function useReportsServer(): void {
  const { account, authState } = useSession()
  const caps = capsOf(account?.capabilities ?? [])
  const on = account !== null && authState === 'authenticated'
  const wantsDashboard = caps.dashboard && caps.orders

  const q = useQuery({
    queryKey: [...REPORTS_KEY, account?.account_id, account?.tenant_id, caps.dashboard, caps.orders, caps.badges],
    queryFn: async () => {
      const [dashboard, alerts, badges] = await Promise.all([
        wantsDashboard ? read(fetchDashboard()) : Promise.resolve(null),
        caps.dashboard ? read(fetchAlerts()) : Promise.resolve(null),
        caps.badges ? read(fetchBadges()) : Promise.resolve(null),
      ])
      const unread: ReportSlice[] = []
      if (dashboard && !dashboard.ok) unread.push('dashboard')
      if (alerts && !alerts.ok) unread.push('alerts')
      if (badges && !badges.ok) unread.push('badges')
      return {
        dashboard: dashboard?.ok ? dashboard.value : null,
        alerts: alerts?.ok ? alerts.value : [],
        badges: badges?.ok ? badges.value : null,
        unread,
      }
    },
    enabled: on,
    retry: false,
    staleTime: 30_000,
    refetchInterval: 60_000,
  })

  const { data, error, isPending } = q
  useEffect(() => {
    if (on && data) setServerReports({ ...data, loading: false, caps })
    else if (on && error) setServerReports({ dashboard: null, alerts: [], badges: null, loading: false, caps, unread: ['dashboard', 'alerts', 'badges'] })
    else if (on && isPending) setServerReports({ dashboard: null, alerts: [], badges: null, loading: true, caps, unread: [] })
    else leaveServerReports()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `caps` is rebuilt from the account each render
  }, [on, data, error, isPending, caps.dashboard, caps.orders, caps.badges, caps.priced])
}
