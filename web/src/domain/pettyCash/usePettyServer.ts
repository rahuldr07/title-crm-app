import { useEffect } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useSession } from '@/domain/auth/SessionProvider'
import { AppError } from '@/shared/lib/errors'
import { createWriteQueue } from '@/shared/lib/writeQueue'
import { addBox, addCount, addEntry, changeBox, fetchBoxes, fetchCounts, fetchLedger, type BoxBody, type EntryKindCode } from './petty.api'
import { leaveServerPetty, setServerPetty, type PettyCaps, type PettySlice } from './pettyBook'

const PETTY_KEY = ['petty-cash']

const queue = createWriteQueue()

export const usePettyWritesPending = queue.usePending

const capsOf = (held: readonly string[]): PettyCaps => ({
  view: held.includes('petty_cash.view'),
  record: held.includes('petty_cash.record'),
  count: held.includes('petty_cash.count'),
  manage: held.includes('petty_cash.manage'),
})

export function usePettyServer(): void {
  const { account, authState } = useSession()
  const caps = capsOf(account?.capabilities ?? [])
  const on = account !== null && authState === 'authenticated' && caps.view

  const q = useQuery({
    queryKey: [...PETTY_KEY, 'book', account?.account_id, account?.tenant_id, on],
    queryFn: async () => {
      const unread: PettySlice[] = []
      const boxes = await fetchBoxes().catch(() => {
        unread.push('boxes')
        return []
      })
      const box = boxes.find((b) => !b.retired) ?? boxes[0]
      const ledger = box
        ? await fetchLedger(box.id).catch(() => {
            unread.push('ledger')
            return []
          })
        : []
      const counts = box
        ? await fetchCounts(box.id).catch(() => {
            unread.push('counts')
            return []
          })
        : []
      return { boxes, ledger, counts, unread }
    },
    enabled: on,
    retry: false,
    staleTime: 20_000,
  })

  const { data, error, isPending } = q
  useEffect(() => {
    if (on && data) setServerPetty({ ...data, caps })
    else if (on && error) setServerPetty({ boxes: [], ledger: [], counts: [], caps, unread: ['boxes', 'ledger', 'counts'] })
    else if (!on || isPending) leaveServerPetty()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `caps` is rebuilt from the account each render
  }, [on, data, error, isPending, caps.view, caps.record, caps.count, caps.manage])
}

const reason = (e: unknown): string => (e instanceof AppError ? e.message : 'The server could not be reached. Try again.')

export function usePettyWrites() {
  const queryClient = useQueryClient()
  const attempt = <T,>(work: () => Promise<T>): Promise<{ error: string | null; value?: T }> =>
    queue.run(async () => {
      try {
        return { error: null, value: await work() }
      } catch (e) {
        return { error: reason(e) }
      } finally {
        await queryClient.invalidateQueries({ queryKey: PETTY_KEY })
      }
    })
  return {
    openBox: (body: BoxBody) => attempt(() => addBox(body)),
    changeBox: (id: string, body: Partial<BoxBody>) => attempt(() => changeBox(id, body)),
    entry: (id: string, body: { kind: EntryKindCode; what: string; party?: string; amount: string; receipt: boolean }) => attempt(() => addEntry(id, body)),
    count: (id: string, body: { counted: string; note?: string }) => attempt(() => addCount(id, body)),
  }
}
