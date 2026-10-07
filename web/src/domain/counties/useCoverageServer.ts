import { useEffect } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useSession } from '@/domain/auth/SessionProvider'
import { AppError } from '@/shared/lib/errors'
import { addCounty, addLink, changeCounty, changeLink, fetchCounties, fetchLinkChecks, removeCounty, removeLink, runLinkCheck } from './counties.api'
import { checkFrom, countyFrom } from './counties.map'
import { currentCheck, leaveServerCoverage, setServerCoverage } from './counties'
import type { County, CountyLink } from '@/data/types'

const KEY = ['coverage']
const RECHECK_AFTER_MS = 2500

const load = async () => {
  const [counties, checks] = await Promise.all([fetchCounties(), fetchLinkChecks()])
  return { counties: counties.map(countyFrom), check: checkFrom(checks, currentCheck()) }
}

const reason = (e: unknown): string => (e instanceof AppError ? e.message : 'The server could not be reached. Try again.')

export function useCoverageServer(): void {
  const { account, authState } = useSession()
  const on = account !== null && authState === 'authenticated'
  const coverage = useQuery({ queryKey: KEY, queryFn: load, enabled: on, retry: false, staleTime: 30_000 })
  const manage = account?.capabilities.includes('counties.manage') ?? false

  const { data, error } = coverage
  useEffect(() => {
    if (on && data) setServerCoverage(data.counties, data.check, manage)
    else if (error instanceof AppError && error.status === 403) setServerCoverage([], checkFrom({ last_checked_at: null }, currentCheck()), false)
    else if (!on || error) leaveServerCoverage()
  }, [on, data, error, manage])
}

export interface CountyDraft {
  n: string
  st: string
  idx: number | null
  urls: Record<string, string>
}

export function useCoverageWrites() {
  const queryClient = useQueryClient()
  const refetch = () => queryClient.invalidateQueries({ queryKey: KEY })

  const attempt = async (work: () => Promise<void>): Promise<string | null> => {
    try {
      await work()
      return null
    } catch (e) {
      return reason(e)
    } finally {
      await refetch()
    }
  }

  const syncLinks = async (countyId: string, was: Record<string, CountyLink>, urls: Record<string, string>) => {
    for (const [kind, raw] of Object.entries(urls)) {
      const url = raw.trim()
      const prev = was[kind]
      if (prev?.id) {
        if (!url) await removeLink(countyId, prev.id)
        else if (url !== prev.u) await changeLink(countyId, prev.id, { url })
      } else if (url) {
        await addLink(countyId, { kind, url })
      }
    }
  }

  return {
    saveCounty: (draft: CountyDraft, was: County | null) =>
      attempt(async () => {
        if (was?.id) {
          await changeCounty(was.id, { name: draft.n, index_start_year: draft.idx })
          await syncLinks(was.id, was.links, draft.urls)
          return
        }
        const made = await addCounty({ state: draft.st, name: draft.n, index_start_year: draft.idx })
        await syncLinks(made.id, {}, draft.urls)
      }),
    removeCounty: (county: County) =>
      attempt(async () => {
        if (county.id) await removeCounty(county.id)
      }),
    saveLink: (county: County, kind: string, url: string) =>
      attempt(() => syncLinks(county.id ?? '', county.links, { [kind]: url })),
    runCheck: () =>
      attempt(async () => {
        await runLinkCheck()
        setTimeout(() => void refetch(), RECHECK_AFTER_MS)
      }),
  }
}
