import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/domain/recruitment/hiring.api', async (load) => ({
  ...(await load<typeof import('@/domain/recruitment/hiring.api')>()),
  joinCandidate: vi.fn(() => Promise.resolve({})),
}))
vi.mock('@/domain/auth/SessionProvider', () => ({ useSession: () => ({ account: null, authState: 'anonymous' }) }))

import { useHiringWrites } from '@/domain/recruitment/useHiringServer'

describe('a recruit joining', () => {
  it('refreshes the staff list', async () => {
    const client = new QueryClient()
    const staffKey = ['staff-book', 'a1', 't1', true, true, true]
    client.setQueryData(staffKey, [])
    let writes: ReturnType<typeof useHiringWrites> | undefined
    const Probe = () => {
      writes = useHiringWrites()
      return null
    }
    renderToString(createElement(QueryClientProvider, { client }, createElement(Probe)))
    await writes?.join('c1', {} as never)
    expect(client.getQueryState(staffKey)?.isInvalidated).toBe(true)
  })
})
