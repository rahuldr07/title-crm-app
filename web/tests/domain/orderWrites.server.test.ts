import { createElement } from 'react'
import { renderToString } from 'react-dom/server'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppError } from '@/shared/lib/errors'
import { wallNow } from '@/shared/lib/clock'
import type { Order } from '@/data/types'

const api = vi.hoisted(() => ({
  createOrder: vi.fn(),
  moveOrder: vi.fn(),
  cancelOrder: vi.fn(),
  reopenOrder: vi.fn(),
  startWork: vi.fn(),
  pauseWork: vi.fn(),
  fetchOrdersMatching: vi.fn(),
}))

vi.mock('@/domain/orders/orders.api', async (load) => ({ ...(await load<typeof import('@/domain/orders/orders.api')>()), ...api }))
vi.mock('@/domain/auth/SessionProvider', () => ({ useSession: () => ({ account: null, authState: 'anonymous' }) }))

import { useOrderWrites } from '@/domain/orders/useOrdersServer'

type Writes = ReturnType<typeof useOrderWrites>

function setup(): { writes: Writes; invalidated: unknown[][] } {
  const client = new QueryClient()
  const invalidated: unknown[][] = []
  client.invalidateQueries = ((filter: { queryKey?: unknown[] }) => {
    invalidated.push(filter.queryKey ?? [])
    return Promise.resolve()
  }) as typeof client.invalidateQueries
  let writes: Writes | undefined
  const Probe = () => {
    writes = useOrderWrites()
    return null
  }
  renderToString(createElement(QueryClientProvider, { client }, createElement(Probe)))
  if (!writes) throw new Error('the hook did not run')
  return { writes, invalidated }
}

const body = {
  client_id: 'c1',
  product_id: 'p1',
  client_code: 'MGR',
  client_name: 'Meridian',
  product_code: 'FS',
  product_name: 'Full search',
  tier: 'standard' as const,
  property_street: '12 Main St',
  property_city: 'Johnstown',
  property_state: 'PA',
  client_file_number: 'F-1',
}

const landed = (number: string) => ({
  number,
  client_id: 'c1',
  product_id: 'p1',
  client_code: 'MGR',
  client_name: 'Meridian',
  product_code: 'FS',
  product_name: 'Full search',
  client_file_number: 'F-1',
  property_street: '12 Main St',
  property_city: 'Johnstown',
  property_state: 'PA',
  received_at: wallNow().toISOString(),
  due_at: '2026-10-16T14:00:00Z',
})

const held = { id: 'ORD-1', srv: { uuid: 'u1', code: 'search', version: 4, resume: null } } as unknown as Order

beforeEach(() => {
  for (const fn of Object.values(api)) fn.mockReset()
})

describe('creating an order', () => {
  it('returns the number and due date of a clean create', async () => {
    api.createOrder.mockResolvedValue({ number: 'ORD-7', due_at: '2026-10-16T14:00:00Z' })
    const { writes } = setup()
    const out = await writes.create(body)
    expect(out).toMatchObject({ failure: null, number: 'ORD-7', due: '2026-10-16T14:00:00Z' })
    expect(api.fetchOrdersMatching).not.toHaveBeenCalled()
  })

  it('looks the order up by client file number after a timeout and does not post it twice', async () => {
    api.createOrder.mockRejectedValueOnce(new AppError('timeout'))
    api.fetchOrdersMatching.mockResolvedValue([landed('ORD-8')])
    const { writes } = setup()
    const out = await writes.create({ ...body, client_file_number: 'F-1' })
    expect(out).toMatchObject({ failure: null, number: 'ORD-8' })
    expect(api.createOrder).toHaveBeenCalledTimes(1)
    expect(api.fetchOrdersMatching).toHaveBeenCalledWith('F-1', 'c1')
  })

  it('on a retry after an unconfirmed create, finds the order first and posts nothing', async () => {
    const mine = { ...body, client_file_number: 'F-2' }
    api.createOrder.mockRejectedValueOnce(new AppError('network'))
    api.fetchOrdersMatching.mockResolvedValueOnce([])
    const { writes } = setup()
    const first = await writes.create(mine)
    expect(first.failure?.message).toMatch(/not placed twice/)
    api.fetchOrdersMatching.mockResolvedValueOnce([{ ...landed('ORD-9'), client_file_number: 'F-2' }])
    const again = await writes.create(mine)
    expect(again).toMatchObject({ failure: null, number: 'ORD-9' })
    expect(api.createOrder).toHaveBeenCalledTimes(1)
  })

  it('does not treat a refusal as unsure', async () => {
    api.createOrder.mockRejectedValue(new AppError('validation', 'Pick a county.', 422))
    const { writes } = setup()
    const out = await writes.create({ ...body, client_file_number: 'F-3' })
    expect(out.failure?.message).toBe('Pick a county.')
    expect(api.fetchOrdersMatching).not.toHaveBeenCalled()
  })
})

describe('a move that finds the order already changed', () => {
  it('marks a 409 version change stale and refetches the orders', async () => {
    api.moveOrder.mockRejectedValue(new AppError('conflict', 'x', 409, { code: 'orders.version_changed' }))
    const { writes, invalidated } = setup()
    const out = await writes.move(held, 'sq', '', '')
    expect(out.failure).toMatchObject({ stale: true })
    expect(out.failure?.message).toMatch(/ORD-1/)
    expect(invalidated.some((k) => k[0] === 'orders')).toBe(true)
  })

  it('sends the status and version from the order on screen', async () => {
    api.moveOrder.mockResolvedValue({})
    const { writes } = setup()
    await writes.move(held, 'sq', '', '')
    expect(api.moveOrder).toHaveBeenCalledWith('u1', expect.objectContaining({ expected_status: 'search', lock_version: 4 }))
  })

  it('refetches after a status change on cancel too, and reports it as stale', async () => {
    api.cancelOrder.mockRejectedValue(new AppError('conflict', 'x', 409, { code: 'orders.status_changed' }))
    const { writes, invalidated } = setup()
    const out = await writes.cancel(held, 'Client withdrew', '')
    expect(out.failure?.stale).toBe(true)
    expect(invalidated.length).toBeGreaterThan(0)
  })

  it('refetches on any 409, even one it does not know', async () => {
    api.reopenOrder.mockRejectedValue(new AppError('conflict', 'Locked', 409, { code: 'orders.locked' }))
    const { writes, invalidated } = setup()
    const out = await writes.reopen(held, 'Mistake', '', '')
    expect(out.failure).toMatchObject({ stale: false, message: 'Locked' })
    expect(invalidated.length).toBeGreaterThan(0)
  })

  it('refuses an order that is not on the server', async () => {
    const { writes } = setup()
    const out = await writes.move({ id: 'ORD-2' } as Order, 'sq', '', '')
    expect(out.failure?.message).toMatch(/not on the server/)
  })
})

describe('starting and pausing work', () => {
  it('starts and pauses the stage on the server and refetches the orders', async () => {
    api.startWork.mockResolvedValue({})
    api.pauseWork.mockResolvedValue({})
    const { writes, invalidated } = setup()
    expect((await writes.start(held, 'search')).failure).toBeNull()
    expect(api.startWork).toHaveBeenCalledWith('u1', 'search')
    expect((await writes.pause(held, 'search')).failure).toBeNull()
    expect(api.pauseWork).toHaveBeenCalledWith('u1', 'search')
    expect(invalidated).toContainEqual(['orders'])
  })

  it('says why when the stage is no longer the order\'s', async () => {
    api.startWork.mockRejectedValue(new AppError('conflict', 'This order is not on that stage now; start it when it reaches you.', 409, { code: 'orders.stage_not_current' }))
    const { writes } = setup()
    expect((await writes.start(held, 'search')).failure?.message).toMatch(/not on that stage/)
  })
})
