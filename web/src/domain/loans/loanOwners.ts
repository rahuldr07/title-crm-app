import { createStore, useStore } from '@/shared/lib/store'

export const loanOwners = createStore<Record<string, string>>({})

export const useLoanOwners = (): Record<string, string> => useStore(loanOwners)
