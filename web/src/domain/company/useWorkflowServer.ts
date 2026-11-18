import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useSession } from '@/domain/auth/SessionProvider'
import { companyStore } from './companyStore'
import { fetchWorkflow } from './workflow.api'
import { workflowFrom } from './workflow.map'

export const WORKFLOW_KEY = ['workflow']

const holdWorkflow = (workflow: ReturnType<typeof workflowFrom> | undefined): void => {
  if (companyStore.get().workflow === workflow) return
  companyStore.update((prev) => {
    const { workflow: _held, ...rest } = prev
    return workflow ? { ...rest, workflow } : rest
  })
}

export function useWorkflowServer(): void {
  const { account, authState } = useSession()
  const on = account !== null && authState === 'authenticated' && account.capabilities.includes('orders.view')
  const { data } = useQuery({
    queryKey: [...WORKFLOW_KEY, account?.account_id, account?.tenant_id],
    queryFn: async () => workflowFrom(await fetchWorkflow()),
    enabled: on,
    retry: false,
    staleTime: 60_000,
  })
  useEffect(() => holdWorkflow(on ? data : undefined), [on, data])
}
