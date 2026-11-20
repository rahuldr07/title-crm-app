import { useQuery } from '@tanstack/react-query'
import { z } from 'zod/mini'
import { useSession } from '@/domain/auth/SessionProvider'
import { http } from '@/shared/lib/http/client'

const Risk = z.object({
  order_id: z.string(),
  number: z.string(),
  client_name: z.string(),
  product_code: z.string(),
  stage: z.string(),
  due_at: z.string(),
  behind: z.boolean(),
  doomed: z.boolean(),
  needs_hours: z.number(),
  remaining_hours: z.number(),
  short_hours: z.number(),
})

const Risks = z.object({ rows: z.array(Risk), total: z.number() })

type BudgetRisk = z.infer<typeof Risk>

export function useBudgetRisks(on: boolean) {
  const { account, authState } = useSession()
  const read = useQuery({
    queryKey: ['sla', 'budget-risks', account?.account_id, account?.tenant_id],
    queryFn: () => http.get('/orders/budget-risks', { schema: Risks }),
    enabled: on && account !== null && authState === 'authenticated',
    retry: false,
    staleTime: 30_000,
  })
  return { rows: read.data?.rows ?? [], total: read.data?.total ?? 0, failed: read.isError, loading: read.isPending }
}
