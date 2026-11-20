import { useQuery } from '@tanstack/react-query'
import { useSession } from '@/domain/auth/SessionProvider'
import { fetchReport } from './reports.api'

export function useClientMonth(clientId: string | undefined, since: string, until: string): { received: number; sent: number } | undefined {
  const { account, authState } = useSession()
  const read = useQuery({
    queryKey: ['reports', 'client-month', account?.account_id, account?.tenant_id, clientId, since, until],
    queryFn: () => fetchReport('received_delivered', { since, until, client_id: clientId ?? '' }),
    enabled: !!clientId && account !== null && authState === 'authenticated',
    retry: false,
    staleTime: 30_000,
  })
  const w = read.data
  if (!w?.totals) return undefined
  const at = (key: string) => Number(w.totals?.[w.columns.findIndex((c) => c.key === key)] ?? 0)
  return { received: at('received'), sent: at('delivered') }
}
