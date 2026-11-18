import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useSession } from '@/domain/auth/SessionProvider'
import { companyStore } from './companyStore'
import { fetchWorkflow } from './workflow.api'
import { workflowFrom } from './workflow.map'
import { setWorkflowBook } from './workflowBook'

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
  const connected = account !== null && authState === 'authenticated'
  const on = connected && account.capabilities.includes('orders.view')
  const { data, isError } = useQuery({
    queryKey: [...WORKFLOW_KEY, account?.account_id, account?.tenant_id],
    queryFn: async () => workflowFrom(await fetchWorkflow()),
    enabled: on,
    retry: false,
    staleTime: 60_000,
  })
  useEffect(() => holdWorkflow(on ? data : undefined), [on, data])
  const manage = connected && account.capabilities.includes('settings.workflow.manage')
  useEffect(() => setWorkflowBook({ server: connected, view: on, unread: connected && (!on || (isError && !data)), manage }), [connected, on, isError, data, manage])
}
