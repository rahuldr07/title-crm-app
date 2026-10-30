import { useEffect } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useSession } from '@/domain/auth/SessionProvider'
import { AppError } from '@/shared/lib/errors'
import { createWriteQueue } from '@/shared/lib/writeQueue'
import { addCandidate, addOpening, advanceCandidate, closeOpening, fetchCandidates, fetchOpenings, joinCandidate, rejectCandidate, reopenCandidate, type JoinBody, type OpeningBody } from './hiring.api'
import { leaveServerHiring, setServerHiring, type HiringCaps, type HiringSlice } from './hiringBook'

const HIRING_KEY = ['hiring']

const queue = createWriteQueue()

export const useHiringWritesPending = queue.usePending

const capsOf = (held: readonly string[]): HiringCaps => ({
  view: held.includes('recruitment.view'),
  manage: held.includes('recruitment.manage'),
  people: held.includes('people.manage'),
})

export function useHiringServer(): void {
  const { account, authState } = useSession()
  const caps = capsOf(account?.capabilities ?? [])
  const on = account !== null && authState === 'authenticated' && caps.view

  const q = useQuery({
    queryKey: [...HIRING_KEY, 'book', account?.account_id, account?.tenant_id, on],
    queryFn: async () => {
      const unread: HiringSlice[] = []
      const [openings, candidates] = await Promise.all([
        fetchOpenings().catch(() => {
          unread.push('openings')
          return []
        }),
        fetchCandidates().catch(() => {
          unread.push('candidates')
          return []
        }),
      ])
      return { openings, candidates, unread }
    },
    enabled: on,
    retry: false,
    staleTime: 20_000,
  })

  const { data, error, isPending } = q
  useEffect(() => {
    if (on && data) setServerHiring({ ...data, caps })
    else if (on && error) setServerHiring({ openings: [], candidates: [], caps, unread: ['openings', 'candidates'] })
    else if (!on || isPending) leaveServerHiring()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `caps` is rebuilt from the account each render
  }, [on, data, error, isPending, caps.view, caps.manage, caps.people])
}

const reason = (e: unknown): string => (e instanceof AppError ? e.message : 'The server could not be reached. Try again.')

export function useHiringWrites() {
  const queryClient = useQueryClient()
  const attempt = <T,>(work: () => Promise<T>): Promise<{ error: string | null; value?: T }> =>
    queue.run(async () => {
      try {
        return { error: null, value: await work() }
      } catch (e) {
        return { error: reason(e) }
      } finally {
        await queryClient.invalidateQueries({ queryKey: HIRING_KEY })
        await queryClient.invalidateQueries({ queryKey: ['staff-book'] })
      }
    })
  return {
    opening: (body: OpeningBody) => attempt(() => addOpening(body)),
    close: (id: string) => attempt(() => closeOpening(id)),
    candidate: (body: { opening_id: string; full_name: string; experience_years: string; source: string; note: string }) => attempt(() => addCandidate(body)),
    advance: (id: string) => attempt(() => advanceCandidate(id)),
    reject: (id: string, why: string) => attempt(() => rejectCandidate(id, why)),
    reopen: (id: string) => attempt(() => reopenCandidate(id)),
    join: (id: string, body: JoinBody) => attempt(() => joinCandidate(id, body)),
  }
}
