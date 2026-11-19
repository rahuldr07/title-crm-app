import { createStore, useStore } from '@/shared/lib/store'

export const approvalCount = createStore(0)

export const useApprovalCount = (): number => useStore(approvalCount)
